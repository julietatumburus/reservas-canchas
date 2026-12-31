import { prisma } from "@/lib/prisma";
import { dayRangeUtc, dateOnlyUtc, dayOfWeekOf, shiftDate } from "@/lib/availability";
import { sportOf, type Sport } from "@/lib/sports";

// Recaudación de un mes del club: lo reservado (precio de reservas y clases
// confirmadas + turnos/clases fijos que caen en el mes) separado por tipo, más
// lo cobrado online como seña. Los turnos fijos no se materializan como
// Booking, así que se expanden acá día por día.

export type Bucket = { count: number; cents: number };
export type MonthRevenue = {
  month: string; // "YYYY-MM"
  reservas: Bucket; // alquiler de cancha suelto
  reservasFijas: Bucket; // turnos fijos de alquiler
  clases: Bucket; // clases sueltas (particulares + grupales)
  clasesFijas: Bucket; // clases fijas semanales
  totalReservas: number;
  totalClases: number;
  total: number;
  porProfesor: { name: string; count: number; cents: number }[];
  seniasOnlineCents: number; // señas aprobadas (MP / confirmadas a mano)
  /** Lo mismo separado por deporte (según la cancha). */
  porDeporte: { sport: Sport; reservas: number; clases: number; total: number }[];
};

const bucket = (): Bucket => ({ count: 0, cents: 0 });

/** "YYYY-MM" válido o null. */
export function parseMonth(s: string | undefined): string | null {
  return s && /^\d{4}-(0[1-9]|1[0-2])$/.test(s) ? s : null;
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

export async function monthRevenue(
  club: { id: string; timezone: string },
  month: string,
  /** Solo un deporte (null = todos). */
  sport: Sport | null = null,
): Promise<MonthRevenue> {
  const first = `${month}-01`;
  const nextFirst = `${shiftMonth(month, 1)}-01`;
  const lastDay = shiftDate(nextFirst, -1);
  const start = dayRangeUtc(first, club.timezone).start;
  const end = dayRangeUtc(nextFirst, club.timezone).start;

  const [bookings, fijos, cierres, senias] = await Promise.all([
    prisma.booking.findMany({
      where: {
        clubId: club.id,
        status: { in: ["CONFIRMED", "COMPLETED"] },
        startTime: { gte: start, lt: end },
      },
      select: { kind: true, priceCents: true, instructor: true, court: { select: { sport: true } } },
    }),
    prisma.recurringBooking.findMany({
      where: {
        clubId: club.id,
        active: true,
        validFrom: { lte: dateOnlyUtc(lastDay) },
        OR: [{ validUntil: null }, { validUntil: { gte: dateOnlyUtc(first) } }],
      },
      include: {
        court: { select: { sport: true } },
        // Días editados (monto distinto o clase no dictada).
        sessions: {
          where: { date: { gte: dateOnlyUtc(first), lte: dateOnlyUtc(lastDay) } },
          select: { date: true, priceCents: true, cancelled: true },
        },
      },
    }),
    prisma.availabilityException.findMany({
      where: {
        court: { clubId: club.id },
        type: "CLOSED",
        date: { gte: dateOnlyUtc(first), lte: dateOnlyUtc(lastDay) },
      },
    }),
    prisma.payment.aggregate({
      where: {
        clubId: club.id,
        type: "BOOKING",
        status: "APPROVED",
        updatedAt: { gte: start, lt: end },
        ...(sport ? { booking: { court: { sport } } } : {}),
      },
      _sum: { amountCents: true },
    }),
  ]);

  const r: MonthRevenue = {
    month,
    reservas: bucket(),
    reservasFijas: bucket(),
    clases: bucket(),
    clasesFijas: bucket(),
    totalReservas: 0,
    totalClases: 0,
    total: 0,
    porProfesor: [],
    seniasOnlineCents: senias._sum.amountCents ?? 0,
    porDeporte: [],
  };
  const deportes = new Map<Sport, { reservas: number; clases: number }>();
  const addDeporte = (sp: string, clase: boolean, cents: number) => {
    const k = sportOf(sp);
    const d = deportes.get(k) ?? { reservas: 0, clases: 0 };
    if (clase) d.clases += cents;
    else d.reservas += cents;
    deportes.set(k, d);
  };
  const profes = new Map<string, { count: number; cents: number }>();
  const addProfe = (name: string | null, cents: number) => {
    const key = (name ?? "").trim() || "Sin profesor";
    const p = profes.get(key) ?? { count: 0, cents: 0 };
    p.count += 1;
    p.cents += cents;
    profes.set(key, p);
  };

  for (const b of bookings) {
    addDeporte(b.court.sport, b.kind === "CLASS", b.priceCents);
    if (sport && sportOf(b.court.sport) !== sport) continue;
    const t = b.kind === "CLASS" ? r.clases : r.reservas;
    t.count += 1;
    t.cents += b.priceCents;
    if (b.kind === "CLASS") addProfe(b.instructor, b.priceCents);
  }

  // Expandir turnos fijos: cada día del mes dentro de la vigencia, salvo que
  // la cancha esté cerrada en ese horario.
  for (let d = first; d <= lastDay; d = shiftDate(d, 1)) {
    const dow = dayOfWeekOf(d);
    const dUtc = dateOnlyUtc(d).getTime();
    for (const f of fijos) {
      if (f.dayOfWeek !== dow) continue;
      if (f.validFrom.getTime() > dUtc) continue;
      if (f.validUntil && f.validUntil.getTime() < dUtc) continue;
      const cerrado = cierres.some(
        (c) =>
          c.courtId === f.courtId &&
          c.date.getTime() === dUtc &&
          (c.startMinutes === null ||
            c.endMinutes === null ||
            (f.startMinutes < c.endMinutes && c.startMinutes < f.endMinutes)),
      );
      if (cerrado) continue;
      const dia = f.sessions.find((x) => x.date.getTime() === dUtc);
      if (dia?.cancelled) continue;
      const cents = dia?.priceCents ?? f.priceCents;
      addDeporte(f.court.sport, f.kind === "CLASS", cents);
      if (sport && sportOf(f.court.sport) !== sport) continue;
      const t = f.kind === "CLASS" ? r.clasesFijas : r.reservasFijas;
      t.count += 1;
      t.cents += cents;
      if (f.kind === "CLASS") addProfe(f.instructor, cents);
    }
  }

  r.totalReservas = r.reservas.cents + r.reservasFijas.cents;
  r.totalClases = r.clases.cents + r.clasesFijas.cents;
  r.total = r.totalReservas + r.totalClases;
  r.porDeporte = [...deportes.entries()]
    .map(([k, v]) => ({ sport: k, ...v, total: v.reservas + v.clases }))
    .sort((a, b) => b.total - a.total);
  r.porProfesor = [...profes.entries()]
    .map(([name, v]) => ({ name, ...v }))
    .sort((a, b) => b.cents - a.cents);
  return r;
}
