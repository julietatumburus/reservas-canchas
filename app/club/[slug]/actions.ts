"use server";

import { hit, HOUR } from "@/lib/rate-limit";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { sendBookingConfirmedEmails } from "@/lib/email";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { getClubBySlug } from "@/lib/club";
import {
  localToUtc,
  isValidDateStr,
  todayInTz,
  shiftDate,
  utcToLocalMinutes,
} from "@/lib/availability";
import { minutesToTime, formatCents } from "@/lib/slots";
import { validarSlot, purgeExpiredPending } from "@/lib/booking";
import { getClubMpToken, marketplaceFeeCents } from "@/lib/mercadopago";
import {
  computeDeposit,
  createMpPreference,
  buildWhatsappLink,
} from "@/lib/payments";
import { upsertJugador } from "@/lib/customers";

export type ReservaResult = {
  error?: string;
  redirectUrl?: string; // MercadoPago checkout
  whatsappLink?: string; // wa.me con mensaje prearmado
  deadlineISO?: string; // vencimiento del comprobante (ISO)
};

// Máximo de turnos futuros por jugador y por club (reservas online).
const MAX_RESERVAS_ACTIVAS = 4;

export async function crearReservaJugador(
  formData: FormData,
): Promise<ReservaResult> {
  const session = await auth();
  if (!session?.user) return { error: "Tenés que ingresar para reservar." };

  const slug = String(formData.get("slug") ?? "");
  const courtId = String(formData.get("courtId") ?? "");
  const dateStr = String(formData.get("date") ?? "");
  const startMinutes = Number(formData.get("startMinutes"));
  const endMinutes = Number(formData.get("endMinutes"));

  const club = await getClubBySlug(slug);
  if (!club) return { error: "Club no encontrado." };
  if (club.subscriptionStatus === "CANCELLED") {
    return { error: "Este club no está tomando reservas online en este momento." };
  }
  // Anti abuso: una cuenta no puede acaparar la agenda.
  if (!hit(`book:${session.user.id}`, 15, HOUR)) {
    return { error: "Hiciste muchos intentos de reserva. Probá de nuevo más tarde." };
  }
  const activas = await prisma.booking.count({
    where: {
      userId: session.user.id,
      clubId: club.id,
      startTime: { gt: new Date() },
      status: { in: ["PENDING", "CONFIRMED"] },
    },
  });
  if (activas >= MAX_RESERVAS_ACTIVAS) {
    return {
      error: `Ya tenés ${activas} turnos próximos en este club. Para reservar más, escribile al club.`,
    };
  }

  if (!isValidDateStr(dateStr)) return { error: "Fecha inválida." };
  if (
    !Number.isInteger(startMinutes) ||
    !Number.isInteger(endMinutes) ||
    endMinutes <= startMinutes
  ) {
    return { error: "Horario inválido." };
  }

  const today = todayInTz(club.timezone);
  const maxDate = shiftDate(today, club.bookingWindowDays);
  if (dateStr < today) return { error: "No se puede reservar en el pasado." };
  if (dateStr > maxDate) {
    return { error: `Solo se reserva hasta ${club.bookingWindowDays} días en el futuro.` };
  }
  if (dateStr === today) {
    const nowMinutes = utcToLocalMinutes(new Date(), club.timezone);
    if (startMinutes <= nowMinutes) return { error: "Ese turno ya pasó." };
  }

  const court = await prisma.court.findFirst({
    where: { id: courtId, clubId: club.id, active: true },
  });
  if (!court) return { error: "Cancha no encontrada." };

  const { error, priceCents } = await validarSlot(
    club.timezone,
    courtId,
    dateStr,
    startMinutes,
    endMinutes,
  );
  if (error) return { error };

  // Libera filas PENDING vencidas de esta cancha (si no, chocan con el unique).
  await purgeExpiredPending(courtId);

  const startUtc = localToUtc(dateStr, startMinutes, club.timezone);
  const endUtc = localToUtc(dateStr, endMinutes, club.timezone);
  const depositCents = computeDeposit(priceCents, club);

  // El jugador queda en la base de alumnos y jugadores del club.
  const customerId = await upsertJugador({
    clubId: club.id,
    userId: session.user.id,
    name: session.user.name,
    email: session.user.email,
  });

  // Sin seña: confirmar directo.
  if (depositCents <= 0) {
    try {
      const creada = await prisma.booking.create({
        data: {
          clubId: club.id,
          courtId,
          userId: session.user.id,
          startTime: startUtc,
          endTime: endUtc,
          status: "CONFIRMED",
          priceCents,
          customerName: session.user.name ?? null,
          customerId,
        },
      });
      after(() => sendBookingConfirmedEmails(creada.id));
    } catch {
      return { error: "Ese turno se acaba de ocupar." };
    }
    revalidatePath(`/club/${slug}`);
    return {};
  }

  // Hay seña: elegir método según config del club.
  // MP: solo si el superadmin lo habilitó Y el club conectó su cuenta.
  const mpToken = club.mpEnabled ? await getClubMpToken(club.id) : null;
  const mpAvailable = !!mpToken;
  const waAvailable = club.whatsappEnabled && !!club.whatsappPhone;

  if (!mpAvailable && !waAvailable) {
    return { error: "El club no tiene un medio de pago configurado para la seña." };
  }

  // Booking PENDING + Payment PENDING con plazo para pagar (MP) o mandar el
  // comprobante (WhatsApp). Si vence, el slot se libera solo.
  const useWhatsapp = !mpAvailable; // si MP no está, vamos por WhatsApp (si está)
  const proofDeadline = new Date(Date.now() + club.proofWindowMinutes * 60_000);

  let bookingId: string;
  let paymentId: string;
  try {
    const result = await prisma.$transaction(async (tx) => {
      const payment = await tx.payment.create({
        data: {
          clubId: club.id,
          type: "BOOKING",
          status: "PENDING",
          amountCents: depositCents,
          currency: "ARS",
        },
      });
      const booking = await tx.booking.create({
        data: {
          clubId: club.id,
          courtId,
          userId: session.user.id,
          startTime: startUtc,
          endTime: endUtc,
          status: "PENDING",
          priceCents,
          customerName: session.user.name ?? null,
          customerId,
          paymentId: payment.id,
          proofDeadline,
        },
      });
      return { booking, payment };
    });
    bookingId = result.booking.id;
    paymentId = result.payment.id;
  } catch {
    return { error: "Ese turno se acaba de ocupar." };
  }

  // --- Flujo WhatsApp ---
  if (useWhatsapp && club.whatsappPhone) {
    const fechaTxt = `${dateStr} ${minutesToTime(startMinutes)}–${minutesToTime(endMinutes)}`;
    const message =
      `Hola! Reservé en ${club.name} - ${court.name} - ${fechaTxt}. ` +
      `Te envío comprobante de transferencia de la seña (${formatCents(depositCents)}).`;
    const link = buildWhatsappLink(club.whatsappPhone, message);
    revalidatePath(`/club/${slug}`);
    return {
      whatsappLink: link,
      deadlineISO: proofDeadline?.toISOString(),
    };
  }

  // --- Flujo MercadoPago ---
  const baseUrl = process.env.AUTH_URL ?? "";
  const pref = await createMpPreference({
    accessToken: mpToken!,
    paymentId,
    amountCents: depositCents,
    description: `Seña ${club.name} · ${dateStr} ${minutesToTime(startMinutes)}`,
    successUrl: `${baseUrl}/mis-turnos`,
    failureUrl: `${baseUrl}/mis-turnos`,
    // pid: con qué Payment (y por ende con qué token de club) leer el pago.
    notificationUrl: `${baseUrl}/api/mp/webhook?pid=${paymentId}`,
    expiresAt: proofDeadline,
    allowCredit: club.mpAllowCredit,
    marketplaceFeeCents: marketplaceFeeCents(depositCents),
  });

  if (!pref) {
    // Rollback si MP falló y no había alternativa.
    await prisma.booking.delete({ where: { id: bookingId } }).catch(() => {});
    await prisma.payment.delete({ where: { id: paymentId } }).catch(() => {});
    return { error: "No pudimos generar el cobro con MercadoPago." };
  }

  await prisma.payment.update({
    where: { id: paymentId },
    data: { mpPreferenceId: pref.preferenceId },
  });

  revalidatePath(`/club/${slug}`);
  return { redirectUrl: pref.initPoint };
}
