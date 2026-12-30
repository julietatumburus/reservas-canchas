import type { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";

// ---- Meses ------------------------------------------------------------------

/** "YYYY-MM" válido. */
export const isMonthStr = (s: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(s);

/** Mes "YYYY-MM" de una fecha "YYYY-MM-DD". */
export const monthOf = (dateStr: string) => dateStr.slice(0, 7);

/** Primer día del mes (columna @db.Date). */
export const monthStart = (m: string) => new Date(`${m}-01T00:00:00.000Z`);

/** Último día del mes (columna @db.Date). */
export function monthEnd(m: string) {
  const [y, mo] = m.split("-").map(Number);
  return new Date(Date.UTC(y, mo, 0));
}

export function shiftMonth(m: string, n: number) {
  const [y, mo] = m.split("-").map(Number);
  const d = new Date(Date.UTC(y, mo - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

export function monthLabel(m: string, short = false) {
  const s = new Intl.DateTimeFormat("es-AR", {
    month: short ? "short" : "long",
    year: short ? "2-digit" : "numeric",
    timeZone: "UTC",
  }).format(monthStart(m));
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export const PAY_METHODS = [
  { v: "EFECTIVO", label: "Efectivo" },
  { v: "TRANSFERENCIA", label: "Transferencia" },
  { v: "OTRO", label: "Otro" },
] as const;
export type PayMethod = (typeof PAY_METHODS)[number]["v"];
export const payMethodLabel = (v: string) => PAY_METHODS.find((p) => p.v === v)?.label ?? v;

export const STATUS_LABEL = {
  PRESENTE: "Presente",
  AVISO: "Faltó con aviso",
  AUSENTE: "Faltó sin aviso",
  RECUPERA: "Recupera",
} as const;
export type AttStatus = keyof typeof STATUS_LABEL;
export const ATT_STATUSES = Object.keys(STATUS_LABEL) as AttStatus[];

/** Por defecto: presente, sin aviso y recupera descuentan; con aviso no. */
export const defaultDebits = (s: AttStatus) => s !== "AVISO";

/** ¿El alumno va ese día de la semana? (días vacíos = todos los del grupo). */
export const goesOn = (days: number[], dow: number) => days.length === 0 || days.includes(dow);

// ---- Packs ------------------------------------------------------------------

type Tx = Prisma.TransactionClient | typeof prisma;

/**
 * Elige de qué pack descontar una clase del alumno en ese mes: el más viejo
 * que todavía tenga clases; si todos están completos, el último (queda
 * "excedido" y se ve en rojo). Sin pack en el mes -> null ("sin pack").
 * `excludeSessionId` evita contar la clase que se está re-guardando.
 */
export async function pickPack(
  tx: Tx,
  clubId: string,
  customerId: string,
  month: string,
  excludeSessionId?: string,
): Promise<string | null> {
  const packs = await tx.studentPack.findMany({
    where: { clubId, customerId, month: monthStart(month) },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      classes: true,
      _count: {
        select: {
          attendance: {
            where: { debits: true, ...(excludeSessionId ? { sessionId: { not: excludeSessionId } } : {}) },
          },
        },
      },
    },
  });
  if (packs.length === 0) return null;
  const libre = packs.find((p) => p.classes === null);
  if (libre) return libre.id;
  const conLugar = packs.find((p) => (p.classes ?? 0) > p._count.attendance);
  return (conLugar ?? packs[packs.length - 1]).id;
}

/** Resumen de un pack: usadas, restantes, pagado y saldo. */
export function packSummary(p: {
  classes: number | null;
  priceCents: number;
  used: number;
  paidCents: number;
}) {
  const restantes = p.classes === null ? null : p.classes - p.used;
  return {
    usadas: p.used,
    restantes,
    excedido: restantes !== null && restantes < 0,
    saldoCents: Math.max(0, p.priceCents - p.paidCents),
    pagado: p.paidCents >= p.priceCents,
  };
}

// ---- Alumnos activos ----------------------------------------------------------

/**
 * Alumnos activos por mes: los que tienen un pack en ese mes o vinieron al
 * menos a una clase. Devuelve, para cada mes, el set de ids.
 */
export async function activeByMonth(clubId: string, months: string[]) {
  const from = monthStart(months[0]);
  const to = monthEnd(months[months.length - 1]);
  const [packs, att] = await Promise.all([
    prisma.studentPack.findMany({
      where: { clubId, month: { gte: from, lte: to } },
      select: { customerId: true, month: true },
    }),
    prisma.attendance.findMany({
      where: {
        session: { clubId, date: { gte: from, lte: to } },
        status: { in: ["PRESENTE", "RECUPERA"] },
      },
      select: { customerId: true, session: { select: { date: true } } },
    }),
  ]);
  const map = new Map<string, Set<string>>(months.map((m) => [m, new Set()]));
  for (const p of packs) map.get(p.month.toISOString().slice(0, 7))?.add(p.customerId);
  for (const a of att) map.get(a.session.date.toISOString().slice(0, 7))?.add(a.customerId);
  return map;
}

/** Horarios que tiene el grupo en esa fecha (según la vigencia de cada uno). */
export async function horariosDelDia(clubId: string, groupId: string, dateStr: string, dow: number) {
  const d = new Date(`${dateStr}T00:00:00.000Z`);
  return prisma.recurringBooking.findMany({
    where: {
      clubId,
      groupId,
      dayOfWeek: dow,
      validFrom: { lte: d },
      OR: [{ validUntil: null }, { validUntil: { gte: d } }],
    },
    orderBy: { startMinutes: "asc" },
    select: { startMinutes: true, endMinutes: true, court: { select: { name: true } } },
  });
}
