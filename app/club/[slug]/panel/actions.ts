"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireClubAccess } from "@/lib/club";
import { formatCents, timeToMinutes } from "@/lib/slots";
import {
  localToUtc,
  dateOnlyUtc,
  isValidDateStr,
  todayInTz,
  shiftDate,
} from "@/lib/availability";
import { validarSlot, purgeExpiredPending } from "@/lib/booking";
import { disconnectClubMp, getClubMpToken } from "@/lib/mercadopago";
import { refundMpPayment } from "@/lib/payments";
import { audit } from "@/lib/audit";
import { fusionarFichas } from "@/lib/alumno-invite";
import { resolveCustomer, searchCustomers, digits, type PersonaLite } from "@/lib/customers";
import { sendBookingConfirmedEmails } from "@/lib/email";
import { after } from "next/server";

const SPORTS = ["PADEL", "TENIS", "FUTBOL", "OTRO"] as const;
type Sport = (typeof SPORTS)[number];

export async function crearCancha(formData: FormData) {
  const slug = String(formData.get("slug"));
  const { club } = await requireClubAccess(slug, ["OWNER", "ADMIN"]);

  const name = String(formData.get("name") ?? "").trim();
  const sportRaw = String(formData.get("sport") ?? "PADEL");
  const sport: Sport = (SPORTS as readonly string[]).includes(sportRaw)
    ? (sportRaw as Sport)
    : "PADEL";
  const surface = String(formData.get("surface") ?? "").trim();
  const indoor = formData.get("indoor") === "on";

  if (name.length < 1) return;

  await prisma.court.create({
    data: { clubId: club.id, name, sport, surface: surface || null, indoor },
  });
  revalidatePath(`/club/${slug}/panel/canchas`);
  revalidatePath(`/club/${slug}/panel`);
}

/** Cambia nombre, deporte, superficie y si es techada. */
export async function editarCancha(formData: FormData) {
  const slug = String(formData.get("slug"));
  const courtId = String(formData.get("courtId"));
  const { club } = await requireClubAccess(slug, ["OWNER", "ADMIN"]);
  const name = String(formData.get("name") ?? "").trim().slice(0, 60);
  const sportRaw = String(formData.get("sport") ?? "");
  if (name.length < 1 || !(SPORTS as readonly string[]).includes(sportRaw)) return;
  const surface = String(formData.get("surface") ?? "").trim().slice(0, 60);
  await prisma.court.updateMany({
    where: { id: courtId, clubId: club.id },
    data: { name, sport: sportRaw as Sport, surface: surface || null, indoor: formData.get("indoor") === "on" },
  });
  revalidatePath(`/club/${slug}`, "layout");
}

export async function borrarCancha(formData: FormData) {
  const slug = String(formData.get("slug"));
  const courtId = String(formData.get("courtId"));
  const { club } = await requireClubAccess(slug, ["OWNER", "ADMIN"]);

  await prisma.court.deleteMany({ where: { id: courtId, clubId: club.id } });
  revalidatePath(`/club/${slug}/panel/canchas`);
  revalidatePath(`/club/${slug}/panel`);
}

export async function toggleCancha(formData: FormData) {
  const slug = String(formData.get("slug"));
  const courtId = String(formData.get("courtId"));
  const active = formData.get("active") === "true";
  const { club } = await requireClubAccess(slug, ["OWNER", "ADMIN"]);

  await prisma.court.updateMany({
    where: { id: courtId, clubId: club.id },
    data: { active: !active },
  });
  revalidatePath(`/club/${slug}/panel/canchas`);
}

export async function agregarHorario(formData: FormData) {
  const slug = String(formData.get("slug"));
  const courtId = String(formData.get("courtId"));
  const { club } = await requireClubAccess(slug, ["OWNER", "ADMIN"]);

  const court = await prisma.court.findFirst({
    where: { id: courtId, clubId: club.id },
  });
  if (!court) return;

  // Varios días y varias duraciones en una sola carga.
  const dias = formData
    .getAll("dias")
    .map((d) => Number(d))
    .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
  const duraciones = formData
    .getAll("duraciones")
    .map((d) => Number(d))
    .filter((n) => Number.isInteger(n) && n > 0 && n <= 600);
  const startMinutes = timeToMinutes(String(formData.get("start") ?? ""));
  const endMinutes = timeToMinutes(String(formData.get("end") ?? ""));

  if (
    dias.length === 0 ||
    duraciones.length === 0 ||
    startMinutes === null ||
    endMinutes === null ||
    endMinutes <= startMinutes
  ) {
    return;
  }

  const data = dias.flatMap((dayOfWeek) =>
    duraciones.map((slotMinutes) => ({
      courtId,
      dayOfWeek,
      startMinutes,
      endMinutes,
      slotMinutes,
      // El precio sale de Tarifas (precio por hora × duración).
      priceCents: 0,
    })),
  );

  await prisma.weeklyAvailability.createMany({ data });
  revalidatePath(`/club/${slug}/panel/canchas/${courtId}`);
}

export async function borrarHorario(formData: FormData) {
  const slug = String(formData.get("slug"));
  const courtId = String(formData.get("courtId"));
  const id = String(formData.get("id"));
  const { club } = await requireClubAccess(slug, ["OWNER", "ADMIN"]);

  await prisma.weeklyAvailability.deleteMany({
    where: { id, court: { clubId: club.id } },
  });
  revalidatePath(`/club/${slug}/panel/canchas/${courtId}`);
}

// ---- Ajustes del club -----------------------------------------------------

const DEPOSIT_MODES = ["NONE", "FIXED", "PERCENT"] as const;
type DepositMode = (typeof DEPOSIT_MODES)[number];

export async function actualizarAjustes(formData: FormData) {
  const slug = String(formData.get("slug"));
  const { club } = await requireClubAccess(slug, ["OWNER", "ADMIN"]);

  const raw = Math.round(Number(formData.get("bookingWindowDays") ?? 14));
  const bookingWindowDays = Math.min(365, Math.max(1, Number.isFinite(raw) ? raw : 14));

  const modeRaw = String(formData.get("depositMode") ?? "NONE");
  const depositMode: DepositMode = (DEPOSIT_MODES as readonly string[]).includes(modeRaw)
    ? (modeRaw as DepositMode)
    : "NONE";

  // En el form la seña fija se carga en pesos; se persiste en centavos.
  const fixedPesos = Math.min(
    99_999_999,
    Math.max(0, Math.round(Number(String(formData.get("depositAmount") ?? "0").replace(/\D/g, "")) || 0)),
  );
  const depositAmountCents = fixedPesos * 100;
  const depositPercent = Math.min(
    100,
    Math.max(0, Math.round(Number(formData.get("depositPercent") ?? 0))),
  );

  // WhatsApp: solo se persiste si el superadmin lo habilitó para este club.
  const whatsappPhoneRaw = String(formData.get("whatsappPhone") ?? "").trim();
  const whatsappPhone = whatsappPhoneRaw.length > 0 ? whatsappPhoneRaw : null;

  // Ventana del comprobante (minutos): 5..120.
  const proofRaw = Math.round(Number(formData.get("proofWindowMinutes") ?? 15));
  const proofWindowMinutes = Math.min(
    120,
    Math.max(5, Number.isFinite(proofRaw) ? proofRaw : 15),
  );

  // El checkbox solo existe si se mostró la sección de MercadoPago.
  const mpAllowCredit =
    formData.get("mpSection") === "1" ? formData.get("mpAllowCredit") === "on" : undefined;

  await prisma.club.update({
    where: { id: club.id },
    data: {
      ...(mpAllowCredit !== undefined ? { mpAllowCredit } : {}),
      bookingWindowDays,
      depositMode,
      depositAmountCents,
      depositPercent,
      whatsappPhone,
      proofWindowMinutes,
    },
  });
  revalidatePath(`/club/${slug}/panel/ajustes`);
  redirect(`/club/${slug}/panel/ajustes?guardado=1`);
}

export async function desconectarMercadoPago(formData: FormData) {
  const slug = String(formData.get("slug"));
  const { club } = await requireClubAccess(slug, ["OWNER", "ADMIN"]);
  await disconnectClubMp(club.id);
  revalidatePath(`/club/${slug}/panel/ajustes`);
}

// ---- Tarifas por franja horaria -------------------------------------------

/** Precio por hora base del club (lo usa todo turno que no caiga en una franja). */
export async function guardarPrecioHora(formData: FormData) {
  const slug = String(formData.get("slug"));
  const { club } = await requireClubAccess(slug, ["OWNER", "ADMIN"]);
  const pesos = Math.min(
    99_999_999,
    Math.max(0, Math.round(Number(String(formData.get("hourly") ?? "0").replace(/\D/g, "")) || 0)),
  );
  await prisma.club.update({ where: { id: club.id }, data: { baseHourlyCents: pesos * 100 } });
  revalidatePath(`/club/${slug}/panel/tarifas`);
  revalidatePath(`/club/${slug}/panel/reservas`);
  revalidatePath(`/club/${slug}`);
}

export async function crearTarifa(formData: FormData): Promise<ReservaResult> {
  const slug = String(formData.get("slug"));
  const { club } = await requireClubAccess(slug, ["OWNER", "ADMIN"]);

  const days = formData
    .getAll("dias")
    .map((d) => Number(d))
    .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
  const startMinutes = timeToMinutes(String(formData.get("start") ?? ""));
  const endRaw = String(formData.get("end") ?? "");
  // "00:00" como fin = medianoche (fin del día).
  const endMinutes = endRaw === "00:00" ? 24 * 60 : timeToMinutes(endRaw);
  const pesos = Math.round(Number(String(formData.get("hourly") ?? "0").replace(/\D/g, "")) || 0);
  const sportRaw = String(formData.get("sport") ?? "");
  const sport = (SPORTS as readonly string[]).includes(sportRaw) ? (sportRaw as Sport) : null;

  if (days.length === 0) return { error: "Elegí al menos un día." };
  if (startMinutes === null || endMinutes === null || endMinutes <= startMinutes) {
    return { error: "Rango horario inválido." };
  }
  if (!Number.isFinite(pesos) || pesos <= 0) return { error: "Cargá el precio por hora." };

  await prisma.priceRule.create({
    data: { clubId: club.id, sport, days, startMinutes, endMinutes, hourlyCents: pesos * 100 },
  });
  revalidatePath(`/club/${slug}/panel/tarifas`);
  revalidatePath(`/club/${slug}/panel/reservas`);
  return {};
}

export async function borrarTarifa(formData: FormData) {
  const slug = String(formData.get("slug"));
  const id = String(formData.get("id") ?? "");
  const { club } = await requireClubAccess(slug, ["OWNER", "ADMIN"]);
  await prisma.priceRule.deleteMany({ where: { id, clubId: club.id } });
  revalidatePath(`/club/${slug}/panel/tarifas`);
  revalidatePath(`/club/${slug}/panel/reservas`);
}

// ---- Cierres / excepciones (anular turnos en una fecha) -------------------

export async function agregarCierre(formData: FormData) {
  const slug = String(formData.get("slug"));
  const { club } = await requireClubAccess(slug, ["OWNER", "ADMIN"]);

  const dateStr = String(formData.get("date") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return;
  const date = new Date(`${dateStr}T00:00:00.000Z`);

  const scope = String(formData.get("courtId") ?? "all"); // "all" | <courtId>
  const modo = String(formData.get("modo") ?? "dia"); // "dia" | "horas"
  const note = String(formData.get("note") ?? "").trim() || null;

  let startMinutes: number | null = null;
  let endMinutes: number | null = null;
  if (modo === "horas") {
    startMinutes = timeToMinutes(String(formData.get("start") ?? ""));
    endMinutes = timeToMinutes(String(formData.get("end") ?? ""));
    if (startMinutes === null || endMinutes === null || endMinutes <= startMinutes) {
      return;
    }
  }

  const courts =
    scope === "all"
      ? await prisma.court.findMany({ where: { clubId: club.id }, select: { id: true } })
      : await prisma.court.findMany({
          where: { id: scope, clubId: club.id },
          select: { id: true },
        });
  if (courts.length === 0) return;

  await prisma.availabilityException.createMany({
    data: courts.map((c) => ({
      courtId: c.id,
      date,
      type: "CLOSED" as const,
      startMinutes,
      endMinutes,
      note,
    })),
  });
  revalidatePath(`/club/${slug}/panel/cierres`);
}

export async function borrarCierre(formData: FormData) {
  const slug = String(formData.get("slug"));
  const ids = String(formData.get("ids") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const { club } = await requireClubAccess(slug, ["OWNER", "ADMIN"]);

  if (ids.length === 0) return;
  await prisma.availabilityException.deleteMany({
    where: { id: { in: ids }, court: { clubId: club.id } },
  });
  revalidatePath(`/club/${slug}/panel/cierres`);
}

// ---- Reservas (agenda del staff) ------------------------------------------

export type ReservaResult = { error?: string };

export async function crearReservaManual(
  formData: FormData,
): Promise<ReservaResult> {
  const slug = String(formData.get("slug"));
  const { club } = await requireClubAccess(slug);

  const courtId = String(formData.get("courtId") ?? "");
  const dateStr = String(formData.get("date") ?? "");
  const startMinutes = Number(formData.get("startMinutes"));
  const endMinutes = Number(formData.get("endMinutes"));
  const customerName = String(formData.get("customerName") ?? "").trim();
  const customerPhone = String(formData.get("customerPhone") ?? "").trim();
  let priceCents = Math.max(0, Math.round(Number(formData.get("priceCents") ?? 0)));

  // Tipo: alquiler de cancha o clase (particular o grupal con cupos).
  const kind = formData.get("kind") === "CLASS" ? "CLASS" : "COURT";
  const instructor = String(formData.get("instructor") ?? "").trim() || null;
  const grupal = kind === "CLASS" && formData.get("classMode") === "GROUP";
  const capacityRaw = Math.round(Number(formData.get("capacity") ?? 0));
  const capacity = grupal ? Math.min(50, Math.max(2, capacityRaw || 4)) : null;
  const unitPriceCents = grupal
    ? Math.max(0, Math.round(Number(formData.get("unitPriceCents") ?? 0)))
    : null;
  if (grupal) priceCents = 0; // se suma a medida que se anotan alumnos

  if (!isValidDateStr(dateStr)) return { error: "Fecha inválida." };
  if (
    !Number.isInteger(startMinutes) ||
    !Number.isInteger(endMinutes) ||
    endMinutes <= startMinutes
  ) {
    return { error: "Horario inválido." };
  }
  if (customerName.length < 2) {
    return {
      error: grupal ? "Poné un nombre a la clase." : "Cargá el nombre del cliente.",
    };
  }

  const court = await prisma.court.findFirst({
    where: { id: courtId, clubId: club.id, active: true },
  });
  if (!court) return { error: "Cancha no encontrada." };

  const { error } = await validarSlot(
    club.timezone,
    courtId,
    dateStr,
    startMinutes,
    endMinutes,
  );
  if (error) return { error };

  await purgeExpiredPending(courtId);

  // Alumno/jugador de la base (las clases grupales llevan nombre de clase).
  const customerId = grupal
    ? null
    : await resolveCustomer({
        clubId: club.id,
        customerId: String(formData.get("customerId") ?? "") || null,
        name: customerName,
        phone: customerPhone,
      });

  try {
    await prisma.booking.create({
      data: {
        clubId: club.id,
        courtId,
        startTime: localToUtc(dateStr, startMinutes, club.timezone),
        endTime: localToUtc(dateStr, endMinutes, club.timezone),
        status: "CONFIRMED",
        priceCents,
        customerName,
        customerPhone: customerPhone || null,
        customerId,
        kind,
        instructor: kind === "CLASS" ? instructor : null,
        capacity,
        unitPriceCents,
      },
    });
  } catch {
    return { error: "Ese turno se acaba de ocupar." };
  }

  revalidatePath(`/club/${slug}/panel/reservas`);
  return {};
}

export type LiberarResult = { error?: string; aviso?: string } | void;

/**
 * Libera (borra) una reserva. Con `devolver=1` y seña cobrada, primero la
 * devuelve: por MP si se pagó por MP; si se confirmó a mano, avisa que la
 * devolución es por fuera. Si la devolución por MP falla, no libera el turno.
 */
export async function cancelarReserva(formData: FormData): Promise<LiberarResult> {
  const slug = String(formData.get("slug"));
  const bookingId = String(formData.get("bookingId") ?? "");
  const devolver = formData.get("devolver") === "1";
  const { club, role, isSuperadmin, user } = await requireClubAccess(slug);

  const booking = await prisma.booking.findFirst({
    where: { id: bookingId, clubId: club.id },
    select: {
      id: true,
      payment: { select: { id: true, status: true, amountCents: true, mpPaymentId: true } },
    },
  });
  if (!booking) return;

  let aviso: string | undefined;
  const pago = booking.payment;
  if (devolver && pago?.status === "APPROVED") {
    if (!isSuperadmin && role !== "OWNER" && role !== "ADMIN") {
      return { error: "Solo el dueño o un admin del club puede devolver la seña." };
    }
    if (pago.mpPaymentId) {
      const token = await getClubMpToken(club.id);
      if (!token) {
        return { error: "Mercado Pago no está conectado: reconectalo en Ajustes para devolver la seña." };
      }
      const r = await refundMpPayment(token, pago.mpPaymentId, `refund-${pago.id}`);
      if (!r.ok) {
        return {
          error:
            "Mercado Pago no aceptó la devolución (puede faltar saldo en la cuenta o el pago ya fue devuelto). El turno sigue reservado.",
        };
      }
      aviso = `Seña de ${formatCents(pago.amountCents)} devuelta por Mercado Pago.`;
    } else {
      aviso = `Esta seña se confirmó a mano: devolvé ${formatCents(pago.amountCents)} por fuera de la app.`;
    }
    await prisma.payment.update({ where: { id: pago.id }, data: { status: "REFUNDED" } });
    after(() =>
      audit(user, "DEPOSIT_REFUND", null, {
        clubId: club.id,
        bookingId: booking.id,
        paymentId: pago.id,
        amountCents: pago.amountCents,
        via: pago.mpPaymentId ? "mp" : "manual",
      }),
    );
  }

  await prisma.booking.deleteMany({
    where: { id: booking.id, clubId: club.id },
  });
  revalidatePath(`/club/${slug}/panel/reservas`);
  return aviso ? { aviso } : undefined;
}

/** Edita info de una reserva (nombre, teléfono, precio, notas). */
export async function editarReserva(formData: FormData) {
  const slug = String(formData.get("slug"));
  const bookingId = String(formData.get("bookingId") ?? "");
  const { club } = await requireClubAccess(slug);

  const customerName = String(formData.get("customerName") ?? "").trim();
  const customerPhoneRaw = String(formData.get("customerPhone") ?? "").trim();
  const customerPhone = customerPhoneRaw.length > 0 ? customerPhoneRaw : null;
  const pesos = Math.max(0, Math.round(Number(formData.get("price") ?? 0)));
  const priceCents = pesos * 100;
  const notesRaw = String(formData.get("notes") ?? "").trim();
  const notes = notesRaw.length > 0 ? notesRaw : null;
  const instructor = String(formData.get("instructor") ?? "").trim() || null;

  if (customerName.length < 2) return;

  const booking = await prisma.booking.findFirst({
    where: { id: bookingId, clubId: club.id },
    select: { kind: true, capacity: true, userId: true },
  });
  if (!booking) return;
  const grupal = booking.kind === "CLASS" && booking.capacity !== null;
  // Reservas online quedan con su jugador; las cargadas a mano se vinculan.
  const customerId =
    grupal || booking.userId
      ? undefined
      : await resolveCustomer({
          clubId: club.id,
          customerId: String(formData.get("customerId") ?? "") || null,
          name: customerName,
          phone: customerPhone,
        });
  const unitPesos = Math.max(0, Math.round(Number(formData.get("unitPrice") ?? 0)));
  const capRaw = Math.round(Number(formData.get("capacity") ?? 0));

  await prisma.booking.update({
    where: { id: bookingId },
    data: {
      customerName,
      customerPhone,
      notes,
      ...(customerId !== undefined ? { customerId } : {}),
      ...(booking.kind === "CLASS" ? { instructor } : {}),
      // En una clase grupal el precio total es la suma de los alumnos.
      ...(grupal
        ? {
            unitPriceCents: unitPesos * 100,
            capacity: Math.min(50, Math.max(2, capRaw || booking.capacity!)),
          }
        : { priceCents }),
    },
  });
  revalidatePath(`/club/${slug}/panel/reservas`);
  revalidatePath(`/club/${slug}/panel/clientes`);
}

// ---- Alumnos de una clase grupal ------------------------------------------

// Siempre acotado al club del que llama (aislamiento entre tenants).
async function recalcularClase(bookingId: string, clubId: string) {
  const agg = await prisma.classAttendee.aggregate({
    where: { bookingId, booking: { clubId } },
    _sum: { priceCents: true },
  });
  await prisma.booking.updateMany({
    where: { id: bookingId, clubId },
    data: { priceCents: agg._sum.priceCents ?? 0 },
  });
}

export async function agregarAlumno(formData: FormData) {
  const slug = String(formData.get("slug"));
  const bookingId = String(formData.get("bookingId") ?? "");
  const { club } = await requireClubAccess(slug);

  const name = String(formData.get("name") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim() || null;
  const pesos = Math.max(0, Math.round(Number(formData.get("price") ?? 0)));
  if (name.length < 2) return;

  const clase = await prisma.booking.findFirst({
    where: { id: bookingId, clubId: club.id, kind: "CLASS", capacity: { not: null } },
    include: { _count: { select: { attendees: true } } },
  });
  if (!clase || clase._count.attendees >= (clase.capacity ?? 0)) return;

  const customerId = await resolveCustomer({
    clubId: club.id,
    customerId: String(formData.get("customerId") ?? "") || null,
    name,
    phone,
  });
  await prisma.classAttendee.create({
    data: { bookingId, name, phone, priceCents: pesos * 100, customerId },
  });
  await recalcularClase(bookingId, club.id);
  revalidatePath(`/club/${slug}/panel/reservas`);
  revalidatePath(`/club/${slug}/panel/reservas/${bookingId}/editar`);
}

export async function quitarAlumno(formData: FormData) {
  const slug = String(formData.get("slug"));
  const bookingId = String(formData.get("bookingId") ?? "");
  const id = String(formData.get("id") ?? "");
  const { club } = await requireClubAccess(slug);

  const { count } = await prisma.classAttendee.deleteMany({
    where: { id, booking: { id: bookingId, clubId: club.id } },
  });
  if (count === 0) return;
  await recalcularClase(bookingId, club.id);
  revalidatePath(`/club/${slug}/panel/reservas`);
  revalidatePath(`/club/${slug}/panel/reservas/${bookingId}/editar`);
}

/** El staff marca el pago recibido (transferencia/WhatsApp) → CONFIRMED. */
export async function confirmarPagoReserva(formData: FormData) {
  const slug = String(formData.get("slug"));
  const bookingId = String(formData.get("bookingId") ?? "");
  const { club } = await requireClubAccess(slug);

  const booking = await prisma.booking.findFirst({
    where: { id: bookingId, clubId: club.id },
    select: { id: true, paymentId: true, status: true },
  });
  if (!booking || booking.status !== "PENDING") return;

  await prisma.$transaction(async (tx) => {
    await tx.booking.update({
      where: { id: booking.id },
      data: { status: "CONFIRMED", proofDeadline: null },
    });
    if (booking.paymentId) {
      await tx.payment.update({
        where: { id: booking.paymentId },
        data: { status: "APPROVED" },
      });
    }
  });
  after(() => sendBookingConfirmedEmails(booking.id));
  revalidatePath(`/club/${slug}/panel/reservas`);
}

// ---- Turnos fijos (reservas recurrentes) ----------------------------------

export async function crearTurnoFijo(
  formData: FormData,
): Promise<ReservaResult> {
  const slug = String(formData.get("slug"));
  const { club } = await requireClubAccess(slug);

  const courtId = String(formData.get("courtId") ?? "");
  const dayOfWeek = Number(formData.get("dayOfWeek"));
  const startMinutes = timeToMinutes(String(formData.get("start") ?? ""));
  const duration = Number(formData.get("duration"));
  const customerName = String(formData.get("customerName") ?? "").trim();
  const customerPhone = String(formData.get("customerPhone") ?? "").trim();
  const priceCents = Math.max(0, Math.round(Number(formData.get("priceCents") ?? 0)));
  const validFromStr = String(formData.get("validFrom") ?? "");
  const validUntilStr = String(formData.get("validUntil") ?? "").trim();
  const kind = formData.get("kind") === "CLASS" ? "CLASS" : "COURT";
  const instructor = String(formData.get("instructor") ?? "").trim() || null;

  if (!Number.isInteger(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6) {
    return { error: "Día inválido." };
  }
  if (startMinutes === null || !Number.isInteger(duration) || duration <= 0) {
    return { error: "Horario inválido." };
  }
  if (customerName.length < 2) return { error: "Cargá el nombre del cliente." };
  if (!isValidDateStr(validFromStr)) return { error: "Fecha de inicio inválida." };
  if (validUntilStr && !isValidDateStr(validUntilStr)) {
    return { error: "Fecha de fin inválida." };
  }

  const court = await prisma.court.findFirst({
    where: { id: courtId, clubId: club.id },
  });
  if (!court) return { error: "Cancha no encontrada." };

  const customerId = await resolveCustomer({
    clubId: club.id,
    customerId: String(formData.get("customerId") ?? "") || null,
    name: customerName,
    phone: customerPhone,
  });

  await prisma.recurringBooking.create({
    data: {
      clubId: club.id,
      customerId,
      courtId,
      dayOfWeek,
      startMinutes,
      endMinutes: startMinutes + duration,
      priceCents,
      customerName,
      customerPhone: customerPhone || null,
      kind,
      instructor: kind === "CLASS" ? instructor : null,
      validFrom: dateOnlyUtc(validFromStr),
      validUntil: validUntilStr ? dateOnlyUtc(validUntilStr) : null,
    },
  });

  revalidatePath(`/club/${slug}/panel/reservas/fijos`);
  revalidatePath(`/club/${slug}/panel/reservas`);
  return {};
}

/**
 * Da de baja un turno fijo a partir de hoy. No se borra la fila: la vigencia
 * pasada sigue contando en el reporte de recaudación de meses anteriores.
 * Si todavía no había empezado, sí se borra.
 */
export async function borrarTurnoFijo(formData: FormData) {
  const slug = String(formData.get("slug"));
  const id = String(formData.get("id") ?? "");
  const { club } = await requireClubAccess(slug);

  const fijo = await prisma.recurringBooking.findFirst({ where: { id, clubId: club.id } });
  if (!fijo) return;

  const ayer = dateOnlyUtc(shiftDate(todayInTz(club.timezone), -1));
  if (fijo.validFrom > ayer) {
    await prisma.recurringBooking.delete({ where: { id } });
  } else {
    await prisma.recurringBooking.update({
      where: { id },
      data: {
        validUntil: fijo.validUntil && fijo.validUntil < ayer ? fijo.validUntil : ayer,
      },
    });
  }
  revalidatePath(`/club/${slug}/panel/reservas/fijos`);
  revalidatePath(`/club/${slug}/panel/reservas`);
}

// ---- Logo del club ---------------------------------------------------------

export type LogoState = { error?: string; ok?: boolean };

export async function subirLogo(_prev: LogoState, formData: FormData): Promise<LogoState> {
  const slug = String(formData.get("slug"));
  const { club, user } = await requireClubAccess(slug, ["OWNER", "ADMIN"]);
  const { hit, HOUR } = await import("@/lib/rate-limit");
  if (!hit(`logo:${user.id}`, 20, HOUR)) return { error: "Demasiados intentos. Probá más tarde." };

  const { processLogo } = await import("@/lib/image-upload");
  const res = await processLogo(formData.get("logo") as File | null);
  if (!res.ok) return { error: res.error };

  const data = new Uint8Array(res.image.data);
  await prisma.clubLogo.upsert({
    where: { clubId: club.id },
    update: { data, mime: res.image.mime },
    create: { clubId: club.id, data, mime: res.image.mime },
  });
  // Versión en la URL para que el navegador no muestre el logo viejo (cache).
  await prisma.club.update({
    where: { id: club.id },
    data: { logoUrl: `/club-logo/${club.slug}?v=${Date.now().toString(36)}` },
  });
  revalidatePath(`/club/${slug}`, "layout");
  return { ok: true };
}

export async function borrarLogo(formData: FormData) {
  const slug = String(formData.get("slug"));
  const { club } = await requireClubAccess(slug, ["OWNER", "ADMIN"]);
  await prisma.clubLogo.deleteMany({ where: { clubId: club.id } });
  await prisma.club.update({ where: { id: club.id }, data: { logoUrl: null } });
  revalidatePath(`/club/${slug}`, "layout");
}

/** Edita un turno fijo: cliente, cancha, día, horario, precio, notas y vigencia. */
export async function editarTurnoFijo(
  formData: FormData,
): Promise<ReservaResult & { nuevoId?: string }> {
  const slug = String(formData.get("slug"));
  const id = String(formData.get("id") ?? "");
  const { club } = await requireClubAccess(slug);

  const fijo = await prisma.recurringBooking.findFirst({ where: { id, clubId: club.id } });
  if (!fijo) return { error: "Turno fijo no encontrado." };

  const courtId = String(formData.get("courtId") ?? "");
  const dayOfWeek = Number(formData.get("dayOfWeek"));
  const startMinutes = timeToMinutes(String(formData.get("start") ?? ""));
  const duration = Number(formData.get("duration"));
  const customerName = String(formData.get("customerName") ?? "").trim();
  const customerPhone = String(formData.get("customerPhone") ?? "").trim() || null;
  const notes = String(formData.get("notes") ?? "").trim().slice(0, 500) || null;
  const instructor = String(formData.get("instructor") ?? "").trim() || null;
  const pesos = Number(String(formData.get("price") ?? "0").replace(/[^\d]/g, "")) || 0;
  const validUntilStr = String(formData.get("validUntil") ?? "").trim();

  if (customerName.length < 2) return { error: "Cargá el nombre." };
  if (!Number.isInteger(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6) return { error: "Día inválido." };
  const durOk = [60, 90, 120].includes(duration) || duration === fijo.endMinutes - fijo.startMinutes;
  if (startMinutes === null || !durOk || duration <= 0 || startMinutes + duration > 24 * 60) {
    return { error: "Horario inválido." };
  }
  if (validUntilStr && !isValidDateStr(validUntilStr)) return { error: "Fecha de fin inválida." };
  const validUntil = validUntilStr ? dateOnlyUtc(validUntilStr) : null;
  if (validUntil && validUntil < fijo.validFrom) {
    return { error: "La fecha de fin no puede ser anterior al inicio." };
  }

  const court = await prisma.court.findFirst({ where: { id: courtId, clubId: club.id } });
  if (!court) return { error: "Cancha no encontrada." };

  const endMinutes = startMinutes + duration;
  // Que no se pise con otro turno fijo vigente en la misma cancha y día.
  const choque = await prisma.recurringBooking.findFirst({
    where: {
      id: { not: fijo.id },
      clubId: club.id,
      courtId,
      dayOfWeek,
      active: true,
      startMinutes: { lt: endMinutes },
      endMinutes: { gt: startMinutes },
      OR: [{ validUntil: null }, { validUntil: { gte: fijo.validFrom } }],
      ...(validUntil ? { validFrom: { lte: validUntil } } : {}),
    },
    select: { customerName: true },
  });
  if (choque) return { error: `Se pisa con el turno fijo de ${choque.customerName}.` };

  const customerId = await resolveCustomer({
    clubId: club.id,
    customerId: String(formData.get("customerId") ?? "") || null,
    name: customerName,
    phone: customerPhone,
  });

  const priceCents = Math.min(pesos, 99_999_999) * 100;
  const datos = {
    customerId,
    customerName,
    customerPhone,
    notes,
    instructor: fijo.kind === "CLASS" ? instructor : null,
  };
  const cambiaAgenda =
    courtId !== fijo.courtId ||
    dayOfWeek !== fijo.dayOfWeek ||
    startMinutes !== fijo.startMinutes ||
    endMinutes !== fijo.endMinutes ||
    priceCents !== fijo.priceCents;
  const hoy = dateOnlyUtc(todayInTz(club.timezone));
  const ayer = dateOnlyUtc(shiftDate(todayInTz(club.timezone), -1));

  // Si ya venía de antes y cambia cancha/día/horario/precio, no reescribimos
  // el pasado (la recaudación de meses anteriores): el fijo viejo termina
  // ayer y arranca uno nuevo hoy con los cambios.
  if (cambiaAgenda && fijo.validFrom < hoy && (!validUntil || validUntil >= hoy)) {
    const nuevo = await prisma.$transaction(async (tx) => {
      await tx.recurringBooking.update({
        where: { id: fijo.id },
        data: { ...datos, validUntil: fijo.validUntil && fijo.validUntil < ayer ? fijo.validUntil : ayer },
      });
      return tx.recurringBooking.create({
        data: {
          ...datos,
          clubId: club.id,
          kind: fijo.kind,
          courtId,
          dayOfWeek,
          startMinutes,
          endMinutes,
          priceCents,
          validFrom: hoy,
          validUntil,
        },
        select: { id: true },
      });
    });
    revalidatePath(`/club/${slug}/panel/reservas/fijos`);
    revalidatePath(`/club/${slug}/panel/reservas`);
    return { nuevoId: nuevo.id };
  }

  await prisma.recurringBooking.update({
    where: { id: fijo.id },
    data: { ...datos, courtId, dayOfWeek, startMinutes, endMinutes, priceCents, validUntil },
  });
  revalidatePath(`/club/${slug}/panel/reservas/fijos`);
  revalidatePath(`/club/${slug}/panel/reservas`);
  return {};
}


// ---- Alumnos y jugadores ---------------------------------------------------

/** Buscador del selector de personas (nombre o teléfono). */
export async function buscarPersonas(slug: string, q: string): Promise<PersonaLite[]> {
  const { club } = await requireClubAccess(slug);
  return searchCustomers(club.id, String(q ?? ""));
}

function personaData(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
  const phone = String(formData.get("phone") ?? "").trim().slice(0, 30) || null;
  const emailRaw = String(formData.get("email") ?? "").trim().toLowerCase().slice(0, 120);
  const email = emailRaw && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw) ? emailRaw : null;
  const notes = String(formData.get("notes") ?? "").trim().slice(0, 500) || null;
  return { name, phone, phoneDigits: digits(phone), email, notes };
}

/** Alta de un alumno desde el panel. */
export async function crearPersona(formData: FormData): Promise<ReservaResult> {
  const slug = String(formData.get("slug"));
  const { club } = await requireClubAccess(slug);
  const data = personaData(formData);
  if (data.name.length < 2) return { error: "Cargá el nombre." };
  if (data.phoneDigits) {
    const dup = await prisma.customer.findFirst({
      where: { clubId: club.id, phoneDigits: data.phoneDigits },
      select: { name: true },
    });
    if (dup) return { error: `Ese teléfono ya es de ${dup.name}.` };
  }
  await prisma.customer.create({ data: { ...data, clubId: club.id, type: "ALUMNO" } });
  revalidatePath(`/club/${slug}/panel/clientes`);
  return {};
}

/** Edita los datos de un alumno/jugador. */
export async function editarPersona(formData: FormData): Promise<ReservaResult> {
  const slug = String(formData.get("slug"));
  const id = String(formData.get("id") ?? "");
  const { club } = await requireClubAccess(slug);
  const data = personaData(formData);
  if (data.name.length < 2) return { error: "Cargá el nombre." };
  const persona = await prisma.customer.findFirst({ where: { id, clubId: club.id }, select: { id: true } });
  if (!persona) return { error: "No encontrado." };
  if (data.phoneDigits) {
    const dup = await prisma.customer.findFirst({
      where: { clubId: club.id, phoneDigits: data.phoneDigits, id: { not: id } },
      select: { name: true },
    });
    if (dup) return { error: `Ese teléfono ya es de ${dup.name}.` };
  }
  await prisma.customer.update({ where: { id }, data });
  revalidatePath(`/club/${slug}/panel/clientes`);
  revalidatePath(`/club/${slug}/panel/clientes/${id}`);
  return {};
}

/** Borra de la base (sus reservas pasadas quedan con el nombre cargado). */
export async function borrarPersona(formData: FormData) {
  const slug = String(formData.get("slug"));
  const id = String(formData.get("id") ?? "");
  const { club } = await requireClubAccess(slug);
  // Con packs o asistencias de clases no se borra: se perderían los pagos.
  const conClases = await prisma.customer.findFirst({
    where: { id, clubId: club.id, OR: [{ packs: { some: {} } }, { attendance: { some: {} } }] },
    select: { id: true },
  });
  if (conClases) redirect(`/club/${slug}/panel/clientes/${id}?noborrar=1`);
  await prisma.customer.deleteMany({ where: { id, clubId: club.id } });
  revalidatePath(`/club/${slug}/panel/clientes`);
  redirect(`/club/${slug}/panel/clientes`);
}

/**
 * Junta dos fichas de la misma persona (ej. el alumno que cargó el club y la
 * cuenta con la que se registró solo). Todo pasa a la ficha que se está viendo.
 */
export async function unificarPersonas(formData: FormData): Promise<{ error?: string }> {
  const slug = String(formData.get("slug"));
  const id = String(formData.get("id") ?? "");
  const otra = String(formData.get("otraId") ?? "");
  const { club, user } = await requireClubAccess(slug, ["OWNER", "ADMIN"]);
  if (!otra) return { error: "Buscá y elegí de la lista la otra ficha." };
  if (otra === id) return { error: "Elegiste la misma persona." };
  const [a, b] = await Promise.all([
    prisma.customer.findFirst({ where: { id, clubId: club.id }, select: { id: true, name: true, userId: true } }),
    prisma.customer.findFirst({ where: { id: otra, clubId: club.id }, select: { id: true, name: true, userId: true } }),
  ]);
  if (!a || !b) return { error: "No se encontró la ficha." };
  if (a.userId && b.userId && a.userId !== b.userId) {
    return { error: "Las dos fichas tienen cuentas distintas en la app: no se pueden juntar." };
  }
  await prisma.$transaction((tx) => fusionarFichas(tx, b.id, a.id));
  after(() => audit(user, "PERSONA_MERGE", null, { clubId: club.id, keep: a.id, merged: b.id, mergedName: b.name }));
  revalidatePath(`/club/${slug}/panel`, "layout");
  redirect(`/club/${slug}/panel/clientes/${a.id}?unificado=1`);
}
