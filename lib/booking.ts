import { prisma } from "@/lib/prisma";
import {
  computeDaySlots,
  dayOfWeekOf,
  dayRangeUtc,
  dateOnlyUtc,
  utcToLocalMinutes,
  type AgendaSlot,
} from "@/lib/availability";
import { priceForSlot, type PriceRuleLite } from "@/lib/pricing";

/** Tarifas por franja del club (para calcular precios de turnos). */
export async function loadPriceRules(clubId: string): Promise<PriceRuleLite[]> {
  return prisma.priceRule.findMany({
    where: { clubId },
    select: { sport: true, days: true, startMinutes: true, endMinutes: true, hourlyCents: true },
  });
}

/**
 * Borra las reservas PENDING cuyo plazo de pago venció en esa cancha, y marca
 * su pago como CANCELLED. Hay que llamarla antes de crear una reserva: aunque
 * la grilla ya muestra libre un slot vencido, la fila sigue existiendo y
 * chocaría con @@unique([courtId, startTime]).
 */
export async function purgeExpiredPending(courtId: string) {
  const vencidas = await prisma.booking.findMany({
    where: { courtId, status: "PENDING", proofDeadline: { lte: new Date() } },
    select: { id: true, paymentId: true },
  });
  if (vencidas.length === 0) return;
  const paymentIds = vencidas.map((b) => b.paymentId).filter((x): x is string => !!x);
  await prisma.$transaction([
    prisma.booking.deleteMany({ where: { id: { in: vencidas.map((b) => b.id) } } }),
    prisma.payment.updateMany({
      where: { id: { in: paymentIds }, status: "PENDING" },
      data: { status: "CANCELLED" },
    }),
  ]);
}

export type AgendaCourt = { id: string; name: string; sport: string };

/**
 * Carga las canchas activas del club y calcula los slots de cada una para una
 * fecha. Usado por la agenda del panel y por la grilla pública del jugador.
 */
export async function loadDaySlots(
  clubId: string,
  timezone: string,
  dateStr: string,
): Promise<{ courts: AgendaCourt[]; slotsByCourt: Record<string, AgendaSlot[]> }> {
  const dow = dayOfWeekOf(dateStr);
  const dateUtc = dateOnlyUtc(dateStr);
  const { start: dayStart, end: dayEnd } = dayRangeUtc(dateStr, timezone);

  const courts = await prisma.court.findMany({
    where: { clubId, active: true },
    orderBy: { createdAt: "asc" },
    include: { availability: { where: { dayOfWeek: dow } } },
  });
  const courtIds = courts.map((c) => c.id);

  const [closures, bookings, recurring, rules] = await Promise.all([
    prisma.availabilityException.findMany({
      where: { courtId: { in: courtIds }, date: dateUtc, type: "CLOSED" },
    }),
    prisma.booking.findMany({
      where: {
        courtId: { in: courtIds },
        status: { not: "CANCELLED" },
        startTime: { gte: dayStart, lt: dayEnd },
      },
      include: {
        user: { select: { name: true } },
        payment: { select: { status: true, amountCents: true } },
        _count: { select: { attendees: true } },
      },
    }),
    prisma.recurringBooking.findMany({
      where: {
        courtId: { in: courtIds },
        dayOfWeek: dow,
        active: true,
        validFrom: { lte: dateUtc },
        OR: [{ validUntil: null }, { validUntil: { gte: dateUtc } }],
        // Una clase fija marcada "no se dictó" ese día libera la cancha.
        sessions: { none: { date: dateUtc, cancelled: true } },
      },
    }),
    loadPriceRules(clubId),
  ]);
  const baseHourlyCents =
    (await prisma.club.findUnique({ where: { id: clubId }, select: { baseHourlyCents: true } }))
      ?.baseHourlyCents ?? 0;

  const slotsByCourt: Record<string, AgendaSlot[]> = {};
  for (const court of courts) {
    const slots = computeDaySlots({
      windows: court.availability.map((w) => ({
        startMinutes: w.startMinutes,
        endMinutes: w.endMinutes,
        slotMinutes: w.slotMinutes,
        priceCents: w.priceCents,
      })),
      closures: closures
        .filter((c) => c.courtId === court.id)
        .map((c) => ({ startMinutes: c.startMinutes, endMinutes: c.endMinutes })),
      bookings: bookings
        .filter((b) => b.courtId === court.id)
        .filter(
          (b) =>
            // Las PENDING con comprobante vencido se consideran liberadas.
            !(b.status === "PENDING" && b.proofDeadline && b.proofDeadline <= new Date()),
        )
        .map((b) => ({
          id: b.id,
          startMinutes: utcToLocalMinutes(b.startTime, timezone),
          endMinutes: utcToLocalMinutes(b.endTime, timezone),
          label: bookingLabel(b),
          pending: b.status === "PENDING",
          kind: b.kind,
          depositPaidCents:
            b.payment?.status === "APPROVED" ? b.payment.amountCents : undefined,
        })),
      recurring: recurring
        .filter((r) => r.courtId === court.id)
        .map((r) => ({
          id: r.id,
          startMinutes: r.startMinutes,
          endMinutes: r.endMinutes,
          label:
            r.kind === "CLASS"
              ? `${r.customerName}${r.instructor ? ` · ${r.instructor}` : ""}`
              : r.customerName,
          kind: r.kind,
        })),
    });

    // Precio de cada duración según las tarifas por franja (si hay).
    for (const slot of slots) {
      slot.durations = slot.durations.map((d) => ({
        ...d,
        priceCents: priceForSlot({
          rules,
          sport: court.sport,
          dayOfWeek: dow,
          startMinutes: slot.startMinutes,
          endMinutes: d.endMinutes,
          baseHourlyCents,
          fallbackCents: d.priceCents,
        }),
      }));
    }
    slotsByCourt[court.id] = slots;
  }

  return {
    courts: courts.map((c) => ({ id: c.id, name: c.name, sport: c.sport })),
    slotsByCourt,
  };
}

function bookingLabel(b: {
  kind: "COURT" | "CLASS";
  customerName: string | null;
  instructor: string | null;
  capacity: number | null;
  user: { name: string | null } | null;
  _count: { attendees: number };
}): string {
  const name = b.customerName ?? b.user?.name ?? "Reservado";
  if (b.kind !== "CLASS") return name;
  const prof = b.instructor ? ` · ${b.instructor}` : "";
  const cupos = b.capacity ? ` (${b._count.attendees}/${b.capacity})` : "";
  return `${name}${prof}${cupos}`;
}

/**
 * Verifica que [startMinutes, endMinutes) sea reservable en esa cancha/fecha:
 * cae dentro de una ventana semanal, no está cerrado, y no se pisa con otra
 * reserva o turno fijo vigente.
 *
 * Devuelve `error` (mensaje) o null si está OK, y el `priceCents` de la ventana
 * que lo contiene (0 si no hay precio o no aplica).
 */
export async function validarSlot(
  timezone: string,
  courtId: string,
  dateStr: string,
  startMinutes: number,
  endMinutes: number,
): Promise<{ error: string | null; priceCents: number }> {
  const dow = dayOfWeekOf(dateStr);

  const court = await prisma.court.findUnique({
    where: { id: courtId },
    select: { clubId: true, sport: true },
  });
  if (!court) return { error: "Cancha no encontrada.", priceCents: 0 };

  // Ventana que contiene el turno; si hay varias, la de esa misma duración.
  const ventanas = await prisma.weeklyAvailability.findMany({
    where: {
      courtId,
      dayOfWeek: dow,
      startMinutes: { lte: startMinutes },
      endMinutes: { gte: endMinutes },
    },
    orderBy: { priceCents: "desc" },
  });
  const ventana =
    ventanas.find((v) => v.slotMinutes === endMinutes - startMinutes) ?? ventanas[0];
  if (!ventana) {
    return { error: "Ese horario no está disponible para esta cancha.", priceCents: 0 };
  }
  const price = priceForSlot({
    rules: await loadPriceRules(court.clubId),
    baseHourlyCents: (
      await prisma.club.findUnique({ where: { id: court.clubId }, select: { baseHourlyCents: true } })
    )?.baseHourlyCents,
    sport: court.sport,
    dayOfWeek: dow,
    startMinutes,
    endMinutes,
    // Precio de la ventana prorrateado a la duración pedida.
    fallbackCents:
      ventana.slotMinutes === endMinutes - startMinutes
        ? ventana.priceCents
        : Math.round((ventana.priceCents * (endMinutes - startMinutes)) / ventana.slotMinutes),
  });

  const dateUtc = dateOnlyUtc(dateStr);
  const cierres = await prisma.availabilityException.findMany({
    where: { courtId, date: dateUtc, type: "CLOSED" },
  });
  const cerrado = cierres.some(
    (c) =>
      c.startMinutes === null ||
      c.endMinutes === null ||
      (startMinutes < c.endMinutes && c.startMinutes < endMinutes),
  );
  if (cerrado) {
    return { error: "La cancha está cerrada en ese horario.", priceCents: price };
  }

  const { start, end } = dayRangeUtc(dateStr, timezone);
  const reservas = await prisma.booking.findMany({
    where: { courtId, status: { not: "CANCELLED" }, startTime: { gte: start, lt: end } },
    select: { startTime: true, endTime: true, status: true, proofDeadline: true },
  });
  const now = new Date();
  const activas = reservas.filter(
    (b) => !(b.status === "PENDING" && b.proofDeadline && b.proofDeadline <= now),
  );
  const pisada = activas.some((b) => {
    const bs = utcToLocalMinutes(b.startTime, timezone);
    const be = utcToLocalMinutes(b.endTime, timezone);
    return startMinutes < be && bs < endMinutes;
  });
  if (pisada) {
    return { error: "Ya hay una reserva en ese horario.", priceCents: price };
  }

  const fijos = await prisma.recurringBooking.findMany({
    where: {
      courtId,
      dayOfWeek: dow,
      active: true,
      validFrom: { lte: dateUtc },
      OR: [{ validUntil: null }, { validUntil: { gte: dateUtc } }],
      sessions: { none: { date: dateUtc, cancelled: true } },
    },
    select: { startMinutes: true, endMinutes: true },
  });
  const pisaFijo = fijos.some(
    (f) => startMinutes < f.endMinutes && f.startMinutes < endMinutes,
  );
  if (pisaFijo) {
    return { error: "Hay un turno fijo en ese horario.", priceCents: price };
  }

  return { error: null, priceCents: price };
}
