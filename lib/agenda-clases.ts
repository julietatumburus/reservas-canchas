import { prisma } from "@/lib/prisma";
import { dateOnlyUtc, dayOfWeekOf, localToUtc, shiftDate, utcToLocalMinutes } from "@/lib/availability";
import { minutesToTime } from "@/lib/slots";
import { sportOf, type Sport } from "@/lib/sports";

export type ClaseItem = {
  key: string;
  date: string;
  start: number;
  end: number;
  sport: Sport;
  tipo: "grupo" | "fija" | "suelta";
  title: string;
  sub: string;
  href: string;
  /** Estado del día: asistencia tomada, no dictada, monto cambiado. */
  estado: "tomada" | "cancelada" | "editada" | null;
  priceCents: number | null;
};

/**
 * Todas las clases (grupos, particulares fijas y sueltas) entre dos fechas
 * "YYYY-MM-DD" inclusive, agrupadas por día.
 */
export async function clasesEntre(
  club: { id: string; timezone: string },
  slug: string,
  from: string,
  to: string,
): Promise<Map<string, ClaseItem[]>> {
  const base = `/club/${slug}/panel`;
  const dFrom = dateOnlyUtc(from);
  const dTo = dateOnlyUtc(to);
  const [fijos, sueltas] = await Promise.all([
    prisma.recurringBooking.findMany({
      where: {
        clubId: club.id,
        kind: "CLASS",
        active: true,
        validFrom: { lte: dTo },
        OR: [{ validUntil: null }, { validUntil: { gte: dFrom } }],
        AND: [{ OR: [{ groupId: null }, { group: { active: true } }] }],
      },
      include: {
        court: { select: { name: true, sport: true } },
        group: {
          select: {
            id: true,
            name: true,
            sport: true,
            sessions: {
              where: { date: { gte: dFrom, lte: dTo } },
              select: { date: true, startMinutes: true, _count: { select: { attendance: true } } },
            },
          },
        },
        sessions: {
          where: { date: { gte: dFrom, lte: dTo } },
          select: { date: true, cancelled: true, priceCents: true, _count: { select: { attendance: true } } },
        },
      },
    }),
    prisma.booking.findMany({
      where: {
        clubId: club.id,
        kind: "CLASS",
        status: { not: "CANCELLED" },
        startTime: { gte: localToUtc(from, 0, club.timezone), lt: localToUtc(shiftDate(to, 1), 0, club.timezone) },
      },
      include: { court: { select: { name: true, sport: true } } },
    }),
  ]);

  const out = new Map<string, ClaseItem[]>();
  const push = (it: ClaseItem) => out.set(it.date, [...(out.get(it.date) ?? []), it]);

  for (let d = from; d <= to; d = shiftDate(d, 1)) {
    const dd = dateOnlyUtc(d);
    const dow = dayOfWeekOf(d);
    for (const f of fijos) {
      if (f.dayOfWeek !== dow || f.validFrom > dd || (f.validUntil && f.validUntil < dd)) continue;
      const prof = f.instructor ? ` · ${f.instructor}` : "";
      if (f.group) {
        const ses = f.group.sessions.find((x) => x.date.getTime() === dd.getTime() && x.startMinutes === f.startMinutes);
        push({
          key: `${f.id}-${d}`,
          date: d,
          start: f.startMinutes,
          end: f.endMinutes,
          sport: sportOf(f.group.sport),
          tipo: "grupo",
          title: f.group.name,
          sub: `${f.court.name}${prof}`,
          href: `${base}/clases/asistencia/${f.group.id}?fecha=${d}&hora=${minutesToTime(f.startMinutes)}`,
          estado: ses && ses._count.attendance > 0 ? "tomada" : null,
          priceCents: null,
        });
      } else {
        const ses = f.sessions.find((x) => x.date.getTime() === dd.getTime());
        push({
          key: `${f.id}-${d}`,
          date: d,
          start: f.startMinutes,
          end: f.endMinutes,
          sport: sportOf(f.court.sport),
          tipo: "fija",
          title: f.customerName,
          sub: `${f.court.name}${prof}`,
          href: `${base}/clases/clase/${f.id}?fecha=${d}`,
          estado: ses?.cancelled ? "cancelada" : ses && (ses.priceCents !== null || ses._count.attendance > 0) ? (ses.priceCents !== null && ses.priceCents !== f.priceCents ? "editada" : "tomada") : null,
          priceCents: ses?.cancelled ? 0 : (ses?.priceCents ?? f.priceCents),
        });
      }
    }
  }
  for (const b of sueltas) {
    const d = new Intl.DateTimeFormat("en-CA", { timeZone: club.timezone }).format(b.startTime);
    push({
      key: b.id,
      date: d,
      start: utcToLocalMinutes(b.startTime, club.timezone),
      end: utcToLocalMinutes(b.endTime, club.timezone),
      sport: sportOf(b.court.sport),
      tipo: "suelta",
      title: b.customerName ?? "Clase",
      sub: `${b.court.name}${b.instructor ? ` · ${b.instructor}` : ""}`,
      href: `${base}/reservas/${b.id}/editar`,
      estado: null,
      priceCents: b.priceCents,
    });
  }
  for (const [k, v] of out) out.set(k, v.sort((a, b) => a.start - b.start || a.title.localeCompare(b.title)));
  return out;
}

/** Ubica los bloques en columnas para que no se tapen (clases a la misma hora). */
export function enCarriles<T extends { start: number; end: number }>(items: T[]) {
  const fines: number[] = [];
  const conCarril = items.map((it) => {
    let lane = fines.findIndex((f) => f <= it.start);
    if (lane === -1) {
      lane = fines.length;
      fines.push(it.end);
    } else fines[lane] = it.end;
    return { ...it, lane };
  });
  return { items: conCarril, lanes: Math.max(1, fines.length) };
}
