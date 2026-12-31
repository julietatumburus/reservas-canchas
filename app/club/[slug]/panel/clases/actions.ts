"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { requireClubAccess } from "@/lib/club";
import { minutesToTime, timeToMinutes } from "@/lib/slots";
import { dateOnlyUtc, isValidDateStr, todayInTz, shiftDate, dayOfWeekOf, localToUtc } from "@/lib/availability";
import { validarSlot, purgeExpiredPending } from "@/lib/booking";
import { resolveCustomer } from "@/lib/customers";
import { audit } from "@/lib/audit";
import { hit, HOUR } from "@/lib/rate-limit";
import { crearInvitacionAlumno } from "@/lib/alumno-invite";
import { sendAlumnoInviteEmail } from "@/lib/email";
import { appUrl } from "@/lib/email-template";
import {
  ATT_STATUSES,
  isMonthStr,
  monthEnd,
  monthOf,
  monthStart,
  pickPack,
  PAY_METHODS,
  type AttStatus,
} from "@/lib/clases";

type Result = { error?: string };

const SPORTS = ["PADEL", "TENIS", "FUTBOL", "OTRO"] as const;
const str = (fd: FormData, k: string, max = 120) => String(fd.get(k) ?? "").trim().slice(0, max);
const pesosToCents = (v: FormDataEntryValue | null) =>
  Math.min(99_999_999, Math.max(0, Math.round(Number(String(v ?? "0").replace(/[^\d]/g, "")) || 0))) * 100;

function refresh(slug: string, groupId?: string) {
  revalidatePath(`/club/${slug}/panel/clases`, "layout");
  if (groupId) revalidatePath(`/club/${slug}/panel/clases/grupos/${groupId}`);
  revalidatePath(`/club/${slug}/panel/reservas`);
}

async function grupoDelClub(clubId: string, id: string) {
  return prisma.classGroup.findFirst({ where: { id, clubId } });
}

function parseDays(fd: FormData) {
  return [...new Set(fd.getAll("days").map(Number))]
    .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
    .sort();
}

// ---- Grupos -------------------------------------------------------------------

function grupoData(fd: FormData) {
  const sportRaw = str(fd, "sport");
  const cap = Number(fd.get("capacity") ?? "");
  return {
    name: str(fd, "name", 60).replace(/\s+/g, " "),
    sport: (SPORTS as readonly string[]).includes(sportRaw) ? (sportRaw as (typeof SPORTS)[number]) : "PADEL",
    instructor: str(fd, "instructor", 60) || null,
    capacity: Number.isInteger(cap) && cap > 0 && cap <= 100 ? cap : null,
    notes: str(fd, "notes", 500) || null,
  };
}

export async function crearGrupo(fd: FormData): Promise<Result> {
  const slug = str(fd, "slug");
  const { club } = await requireClubAccess(slug);
  const data = grupoData(fd);
  if (data.name.length < 2) return { error: "Poné un nombre al grupo (ej. Adultos 17:30)." };
  // Empieza hoy, o el día elegido si es más adelante.
  const hoy = todayInTz(club.timezone);
  const desde = str(fd, "date");
  const today = dateOnlyUtc(isValidDateStr(desde) && desde > hoy ? desde : hoy);
  const r = await leerHorarios(club.id, fd.get("horarios"), today);
  if ("error" in r) return r;
  const g = await prisma.classGroup.create({ data: { ...data, clubId: club.id } });
  if (r.franjas.length > 0) await crearFranjasGrupo(club.id, g, r.franjas, today);
  refresh(slug);
  redirect(`/club/${slug}/panel/clases/grupos/${g.id}?nuevo=1`);
}

export async function editarGrupo(fd: FormData): Promise<Result> {
  const slug = str(fd, "slug");
  const id = str(fd, "id");
  const { club } = await requireClubAccess(slug);
  const g = await grupoDelClub(club.id, id);
  if (!g) return { error: "Grupo no encontrado." };
  const data = grupoData(fd);
  if (data.name.length < 2) return { error: "Poné un nombre al grupo." };
  await prisma.$transaction([
    prisma.classGroup.update({ where: { id }, data }),
    // El nombre y el profe se ven en la agenda.
    prisma.recurringBooking.updateMany({
      where: { groupId: id, clubId: club.id },
      data: { customerName: data.name, instructor: data.instructor },
    }),
  ]);
  refresh(slug, id);
  return {};
}

/** Cierra un horario del grupo desde hoy (o lo borra si todavía no empezó). */
async function terminarHorario(clubId: string, tz: string, id: string) {
  const fijo = await prisma.recurringBooking.findFirst({ where: { id, clubId, groupId: { not: null } } });
  if (!fijo) return;
  const ayer = dateOnlyUtc(shiftDate(todayInTz(tz), -1));
  if (fijo.validFrom > ayer) {
    await prisma.recurringBooking.delete({ where: { id } });
  } else if (!fijo.validUntil || fijo.validUntil > ayer) {
    await prisma.recurringBooking.update({ where: { id }, data: { validUntil: ayer } });
  }
}

/** Archiva el grupo: deja de bloquear la agenda; asistencias y packs quedan. */
export async function archivarGrupo(fd: FormData) {
  const slug = str(fd, "slug");
  const id = str(fd, "id");
  const { club } = await requireClubAccess(slug, ["OWNER", "ADMIN"]);
  const g = await grupoDelClub(club.id, id);
  if (!g) return;
  const archivar = g.active;
  if (archivar) {
    const horarios = await prisma.recurringBooking.findMany({ where: { groupId: id, clubId: club.id }, select: { id: true } });
    for (const h of horarios) await terminarHorario(club.id, club.timezone, h.id);
  }
  await prisma.classGroup.update({ where: { id }, data: { active: !archivar } });
  refresh(slug, id);
}

// ---- Horarios del grupo (bloquean la cancha en la agenda) ---------------------

const DIA_CORTO = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
type Franja = { day: number; start: number; end: number; courtId: string };

/**
 * Lee los horarios del form (JSON de filas {days, start, end, courtId}) y los
 * valida: canchas del club, hasta > desde, sin pisarse entre sí ni con otros
 * turnos fijos vigentes desde `desde`.
 */
async function leerHorarios(
  clubId: string,
  raw: FormDataEntryValue | null,
  desde: Date,
): Promise<{ error: string } | { franjas: Franja[] }> {
  let rows: { days: unknown; start: unknown; end: unknown; courtId: unknown }[];
  try {
    rows = JSON.parse(String(raw ?? "[]"));
    if (!Array.isArray(rows) || rows.length > 20) throw new Error();
  } catch {
    return { error: "Horarios inválidos." };
  }
  const courts = new Map(
    (await prisma.court.findMany({ where: { clubId, active: true }, select: { id: true, name: true } })).map((c) => [c.id, c.name]),
  );
  const franjas: Franja[] = [];
  for (const r of rows) {
    const start = timeToMinutes(String(r.start ?? ""));
    const end = timeToMinutes(String(r.end ?? ""));
    const courtId = String(r.courtId ?? "");
    const days = Array.isArray(r.days) ? [...new Set(r.days.map(Number))] : [];
    if (!courts.has(courtId)) return { error: "Elegí la cancha." };
    if (start === null || end === null || end <= start) return { error: "La hora \"hasta\" tiene que ser después de \"desde\"." };
    if (end - start < 15 || end - start > 6 * 60) return { error: "Revisá la duración de la clase." };
    if (days.length === 0 || days.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) return { error: "Elegí al menos un día." };
    for (const day of days) franjas.push({ day, start, end, courtId });
  }
  if (franjas.length === 0) return { franjas };
  for (let a = 0; a < franjas.length; a++)
    for (let b = a + 1; b < franjas.length; b++) {
      const x = franjas[a], y = franjas[b];
      if (x.day === y.day && x.courtId === y.courtId && x.start < y.end && y.start < x.end)
        return { error: `Hay dos horarios que se pisan el ${DIA_CORTO[x.day]}.` };
    }
  for (const f of franjas) {
    const choque = await prisma.recurringBooking.findFirst({
      where: {
        clubId,
        courtId: f.courtId,
        dayOfWeek: f.day,
        active: true,
        startMinutes: { lt: f.end },
        endMinutes: { gt: f.start },
        OR: [{ validUntil: null }, { validUntil: { gte: desde } }],
      },
      select: { customerName: true },
    });
    if (choque)
      return {
        error: `${DIA_CORTO[f.day]} ${minutesToTime(f.start)} en ${courts.get(f.courtId)}: ya está el turno fijo de ${choque.customerName}.`,
      };
  }
  return { franjas };
}

function crearFranjasGrupo(
  clubId: string,
  g: { id: string; name: string; instructor: string | null },
  franjas: Franja[],
  desde: Date,
) {
  return prisma.recurringBooking.createMany({
    data: franjas.map((f) => ({
      clubId,
      courtId: f.courtId,
      groupId: g.id,
      dayOfWeek: f.day,
      startMinutes: f.start,
      endMinutes: f.end,
      priceCents: 0, // lo que se cobra son los packs
      customerName: g.name,
      kind: "CLASS" as const,
      instructor: g.instructor,
      validFrom: desde,
    })),
  });
}

/** Agrega horarios al grupo (varios días a la vez, cada fila con su horario). */
export async function agregarHorarioGrupo(fd: FormData): Promise<Result> {
  const slug = str(fd, "slug");
  const groupId = str(fd, "groupId");
  const { club } = await requireClubAccess(slug);
  const g = await grupoDelClub(club.id, groupId);
  if (!g || !g.active) return { error: "Grupo no encontrado." };
  const today = dateOnlyUtc(todayInTz(club.timezone));
  const r = await leerHorarios(club.id, fd.get("horarios"), today);
  if ("error" in r) return r;
  if (r.franjas.length === 0) return { error: "Elegí al menos un día." };
  await crearFranjasGrupo(club.id, g, r.franjas, today);
  refresh(slug, groupId);
  return {};
}

export async function quitarHorarioGrupo(fd: FormData) {
  const slug = str(fd, "slug");
  const groupId = str(fd, "groupId");
  const { club } = await requireClubAccess(slug);
  await terminarHorario(club.id, club.timezone, str(fd, "id"));
  refresh(slug, groupId);
}

// ---- Alumnos del grupo ----------------------------------------------------------

export async function agregarMiembro(fd: FormData): Promise<Result> {
  const slug = str(fd, "slug");
  const groupId = str(fd, "groupId");
  const { club } = await requireClubAccess(slug);
  const g = await grupoDelClub(club.id, groupId);
  if (!g) return { error: "Grupo no encontrado." };
  const name = str(fd, "customerName", 80);
  if (name.length < 2) return { error: "Elegí o escribí el alumno." };
  const customerId = await resolveCustomer({
    clubId: club.id,
    customerId: str(fd, "customerId") || null,
    name,
    phone: str(fd, "customerPhone", 30),
  });
  if (!customerId) return { error: "No se pudo cargar el alumno." };
  const ya = await prisma.groupMember.findUnique({ where: { groupId_customerId: { groupId, customerId } } });
  if (ya) return { error: "Ya está en el grupo." };
  await prisma.groupMember.create({ data: { groupId, customerId, days: parseDays(fd) } });
  refresh(slug, groupId);
  return {};
}

export async function editarDiasMiembro(fd: FormData) {
  const slug = str(fd, "slug");
  const { club } = await requireClubAccess(slug);
  const m = await prisma.groupMember.findFirst({
    where: { id: str(fd, "id"), group: { clubId: club.id } },
  });
  if (!m) return;
  await prisma.groupMember.update({ where: { id: m.id }, data: { days: parseDays(fd) } });
  refresh(slug, m.groupId);
}

export async function quitarMiembro(fd: FormData) {
  const slug = str(fd, "slug");
  const { club } = await requireClubAccess(slug);
  const m = await prisma.groupMember.findFirst({
    where: { id: str(fd, "id"), group: { clubId: club.id } },
  });
  if (!m) return;
  await prisma.groupMember.delete({ where: { id: m.id } });
  refresh(slug, m.groupId);
}

// ---- Asistencia -----------------------------------------------------------------

export type AsistenciaRow = { customerId: string; status: AttStatus; debits: boolean };

/**
 * Guarda la asistencia de una clase (un día de un grupo). Cada fila que
 * descuenta toma una clase del pack del alumno de ese mes.
 */
export async function guardarAsistencia(fd: FormData): Promise<Result & { ok?: boolean }> {
  const slug = str(fd, "slug");
  const groupId = str(fd, "groupId");
  const date = str(fd, "date");
  const startMinutes = timeToMinutes(str(fd, "start"));
  const { club, user } = await requireClubAccess(slug);
  const g = await grupoDelClub(club.id, groupId);
  if (!g) return { error: "Grupo no encontrado." };
  if (!isValidDateStr(date) || startMinutes === null) return { error: "Fecha u horario inválido." };
  if (date > todayInTz(club.timezone)) return { error: "No se puede tomar asistencia de una clase futura." };

  let rows: AsistenciaRow[];
  try {
    const raw = JSON.parse(String(fd.get("rows") ?? "[]")) as unknown;
    if (!Array.isArray(raw) || raw.length > 200) throw new Error();
    rows = raw.map((r) => {
      const o = r as Record<string, unknown>;
      const status = String(o.status) as AttStatus;
      if (typeof o.customerId !== "string" || !ATT_STATUSES.includes(status)) throw new Error();
      return { customerId: o.customerId, status, debits: Boolean(o.debits) };
    });
  } catch {
    return { error: "Datos inválidos." };
  }
  const ids = [...new Set(rows.map((r) => r.customerId))];
  if (ids.length !== rows.length) return { error: "Hay un alumno repetido." };
  const validos = await prisma.customer.count({ where: { clubId: club.id, id: { in: ids } } });
  if (validos !== ids.length) return { error: "Alumno no encontrado." };

  const month = monthOf(date);
  await prisma.$transaction(async (tx) => {
    let session = await tx.classSession.findFirst({
      where: { clubId: club.id, groupId, date: dateOnlyUtc(date), startMinutes },
    });
    if (!session) {
      session = await tx.classSession.create({
        data: { clubId: club.id, groupId, date: dateOnlyUtc(date), startMinutes, createdBy: user.email ?? null },
      });
    }
    await tx.attendance.deleteMany({ where: { sessionId: session.id, customerId: { notIn: ids } } });
    for (const r of rows) {
      const packId = r.debits ? await pickPack(tx, club.id, r.customerId, month, session.id) : null;
      await tx.attendance.upsert({
        where: { sessionId_customerId: { sessionId: session.id, customerId: r.customerId } },
        create: { sessionId: session.id, customerId: r.customerId, status: r.status, debits: r.debits, packId },
        update: { status: r.status, debits: r.debits, packId },
      });
    }
  });
  refresh(slug, groupId);
  return { ok: true };
}

/** Borra la asistencia de una clase (ej. se cargó por error o no se dictó). */
export async function borrarClase(fd: FormData) {
  const slug = str(fd, "slug");
  const { club } = await requireClubAccess(slug);
  const s = await prisma.classSession.findFirst({ where: { id: str(fd, "id"), clubId: club.id } });
  if (!s) return;
  await prisma.classSession.delete({ where: { id: s.id } });
  refresh(slug, s.groupId ?? undefined);
  redirect(`/club/${slug}/panel/clases${s.groupId ? `/grupos/${s.groupId}` : ""}`);
}

// ---- Planes de packs --------------------------------------------------------------

function planData(fd: FormData) {
  const libre = fd.get("libre") === "1";
  const n = Number(fd.get("classes"));
  return {
    name: str(fd, "name", 60).replace(/\s+/g, " "),
    classes: libre ? null : Number.isInteger(n) && n > 0 && n <= 100 ? n : NaN,
    priceCents: pesosToCents(fd.get("price")),
  };
}

export async function crearPlan(fd: FormData): Promise<Result> {
  const slug = str(fd, "slug");
  const { club } = await requireClubAccess(slug, ["OWNER", "ADMIN"]);
  const d = planData(fd);
  if (d.name.length < 2) return { error: "Poné un nombre (ej. Pack 8 clases)." };
  if (Number.isNaN(d.classes)) return { error: "Cantidad de clases inválida." };
  await prisma.packPlan.create({ data: { ...d, clubId: club.id } });
  refresh(slug);
  return {};
}

export async function editarPlan(fd: FormData): Promise<Result> {
  const slug = str(fd, "slug");
  const id = str(fd, "id");
  const { club } = await requireClubAccess(slug, ["OWNER", "ADMIN"]);
  const d = planData(fd);
  if (d.name.length < 2) return { error: "Poné un nombre." };
  if (Number.isNaN(d.classes)) return { error: "Cantidad de clases inválida." };
  const r = await prisma.packPlan.updateMany({ where: { id, clubId: club.id }, data: d });
  if (r.count === 0) return { error: "Plan no encontrado." };
  refresh(slug);
  return {};
}

export async function togglePlan(fd: FormData) {
  const slug = str(fd, "slug");
  const { club } = await requireClubAccess(slug, ["OWNER", "ADMIN"]);
  const p = await prisma.packPlan.findFirst({ where: { id: str(fd, "id"), clubId: club.id } });
  if (!p) return;
  await prisma.packPlan.update({ where: { id: p.id }, data: { active: !p.active } });
  refresh(slug);
}

// ---- Packs vendidos y pagos ---------------------------------------------------------

function pagoData(fd: FormData) {
  const method = str(fd, "method");
  const fecha = str(fd, "paidAt");
  return {
    amountCents: pesosToCents(fd.get("amount")),
    method: PAY_METHODS.some((p) => p.v === method) ? method : "EFECTIVO",
    paidAt: isValidDateStr(fecha) ? new Date(`${fecha}T12:00:00.000Z`) : new Date(),
    notes: str(fd, "payNotes", 200) || null,
  };
}

/** Vende un pack a un alumno para un mes (vence el último día de ese mes). */
export async function venderPack(fd: FormData): Promise<Result> {
  const slug = str(fd, "slug");
  const { club, user } = await requireClubAccess(slug);
  const month = str(fd, "month");
  if (!isMonthStr(month)) return { error: "Mes inválido." };
  const plan = await prisma.packPlan.findFirst({ where: { id: str(fd, "planId"), clubId: club.id } });
  if (!plan) return { error: "Elegí el pack." };
  const name = str(fd, "customerName", 80);
  if (name.length < 2) return { error: "Elegí o escribí el alumno." };
  const customerId = await resolveCustomer({
    clubId: club.id,
    customerId: str(fd, "customerId") || null,
    name,
    phone: str(fd, "customerPhone", 30),
  });
  if (!customerId) return { error: "No se pudo cargar el alumno." };

  const priceCents = fd.get("price") ? pesosToCents(fd.get("price")) : plan.priceCents;
  const pago = pagoData(fd);
  await prisma.studentPack.create({
    data: {
      clubId: club.id,
      customerId,
      planId: plan.id,
      name: plan.name,
      classes: plan.classes,
      priceCents,
      month: monthStart(month),
      expiresAt: monthEnd(month),
      notes: str(fd, "notes", 300) || null,
      ...(pago.amountCents > 0
        ? { payments: { create: { ...pago, recordedBy: user.email ?? null } } }
        : {}),
    },
  });
  // Clases de ese mes que ya se habían tomado "sin pack": ahora descuentan de este.
  const sueltas = await prisma.attendance.findMany({
    where: {
      customerId,
      debits: true,
      packId: null,
      session: { clubId: club.id, date: { gte: monthStart(month), lte: monthEnd(month) } },
    },
    orderBy: { session: { date: "asc" } },
    select: { id: true },
  });
  for (const a of sueltas) {
    const packId = await pickPack(prisma, club.id, customerId, month);
    if (packId) await prisma.attendance.update({ where: { id: a.id }, data: { packId } });
  }
  refresh(slug);
  revalidatePath(`/club/${slug}/panel/clientes/${customerId}`);
  return {};
}

export async function registrarPago(fd: FormData): Promise<Result> {
  const slug = str(fd, "slug");
  const { club, user } = await requireClubAccess(slug);
  const pack = await prisma.studentPack.findFirst({ where: { id: str(fd, "packId"), clubId: club.id } });
  if (!pack) return { error: "Pack no encontrado." };
  const pago = pagoData(fd);
  if (pago.amountCents <= 0) return { error: "Cargá el monto." };
  await prisma.packPayment.create({ data: { ...pago, packId: pack.id, recordedBy: user.email ?? null } });
  refresh(slug);
  revalidatePath(`/club/${slug}/panel/clientes/${pack.customerId}`);
  return {};
}

export async function borrarPago(fd: FormData) {
  const slug = str(fd, "slug");
  const { club, user } = await requireClubAccess(slug, ["OWNER", "ADMIN"]);
  const p = await prisma.packPayment.findFirst({
    where: { id: str(fd, "id"), pack: { clubId: club.id } },
    include: { pack: { select: { customerId: true, name: true } } },
  });
  if (!p) return;
  await prisma.packPayment.delete({ where: { id: p.id } });
  await audit(user, "PACK_PAYMENT_DELETE", null, {
    clubId: club.id,
    pack: p.pack.name,
    amountCents: p.amountCents,
    method: p.method,
  });
  refresh(slug);
  revalidatePath(`/club/${slug}/panel/clientes/${p.pack.customerId}`);
}

/** Borra un pack vendido (y sus pagos). Las asistencias quedan "sin pack". */
export async function borrarPack(fd: FormData) {
  const slug = str(fd, "slug");
  const { club, user } = await requireClubAccess(slug, ["OWNER", "ADMIN"]);
  const p = await prisma.studentPack.findFirst({
    where: { id: str(fd, "id"), clubId: club.id },
    include: { payments: { select: { amountCents: true } } },
  });
  if (!p) return;
  await prisma.studentPack.delete({ where: { id: p.id } });
  await audit(user, "PACK_DELETE", null, {
    clubId: club.id,
    pack: p.name,
    paidCents: p.payments.reduce((s, x) => s + x.amountCents, 0),
  });
  refresh(slug);
  revalidatePath(`/club/${slug}/panel/clientes/${p.customerId}`);
}

// ---- Invitar al alumno a la app -------------------------------------------------

export type InvitarResult = { error?: string; url?: string; emailEnviado?: boolean };

/** Genera (o renueva) el link de invitación del alumno y, si tiene email, se lo manda. */
export async function invitarAlumno(fd: FormData): Promise<InvitarResult> {
  const slug = str(fd, "slug");
  const { club, user } = await requireClubAccess(slug);
  if (!hit(`alumno-invite:${user.id}`, 60, HOUR)) return { error: "Demasiadas invitaciones seguidas. Probá en un rato." };
  const c = await prisma.customer.findFirst({ where: { id: str(fd, "id"), clubId: club.id } });
  if (!c) return { error: "Alumno no encontrado." };
  if (c.userId) return { error: "Ya tiene su cuenta vinculada." };

  const emailForm = str(fd, "email").toLowerCase();
  const email = emailForm && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailForm) ? emailForm : c.email;
  if (email && email !== c.email) await prisma.customer.update({ where: { id: c.id }, data: { email } });

  const token = await crearInvitacionAlumno(c.id);
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const base = appUrl() || (host ? `${h.get("x-forwarded-proto") ?? "https"}://${host}` : "");
  const url = `${base}/alumno/${token}`;
  let emailEnviado = false;
  if (email && fd.get("enviarEmail") === "1") {
    emailEnviado = await sendAlumnoInviteEmail({ to: email, name: c.name, clubName: club.name, url });
  }
  await audit(user, "ALUMNO_INVITE", { id: c.id, email }, { clubId: club.id });
  revalidatePath(`/club/${slug}/panel/clientes/${c.id}`);
  return { url, emailEnviado };
}

/** Desvincula la cuenta del alumno (deja de ver sus clases). */
export async function desvincularAlumno(fd: FormData) {
  const slug = str(fd, "slug");
  const { club, user } = await requireClubAccess(slug, ["OWNER", "ADMIN"]);
  const c = await prisma.customer.findFirst({ where: { id: str(fd, "id"), clubId: club.id, type: "ALUMNO" } });
  if (!c || !c.userId) return;
  await prisma.customer.update({ where: { id: c.id }, data: { userId: null, inviteTokenHash: null, inviteExpires: null } });
  await audit(user, "ALUMNO_UNLINK", { id: c.id, email: c.email }, { clubId: club.id });
  revalidatePath(`/club/${slug}/panel/clientes/${c.id}`);
}

// ---- Clases particulares ------------------------------------------------------------

/**
 * Clase particular: una sola vez (reserva tipo clase) o todas las semanas
 * (turno fijo tipo clase). En los dos casos ocupa la cancha en la agenda.
 */
export async function crearParticular(fd: FormData): Promise<Result> {
  const slug = str(fd, "slug");
  const { club } = await requireClubAccess(slug);

  const courtId = str(fd, "courtId");
  const date = str(fd, "date");
  const startMinutes = timeToMinutes(str(fd, "start"));
  const endRaw = timeToMinutes(str(fd, "end"));
  const semanal = fd.get("semanal") === "1";
  const instructor = str(fd, "instructor", 60) || null;
  const priceCents = pesosToCents(fd.get("price"));
  const people = Math.min(3, Math.max(1, Math.round(Number(fd.get("people")) || 1)));
  const alumnos: { name: string; phone: string; id: string }[] = [];
  for (let k = 0; k < people; k++) {
    const suf = k === 0 ? "" : String(k + 1);
    const n = str(fd, `customerName${suf}`, 80);
    if (n.length < 2) return { error: people === 1 ? "Elegí o escribí el alumno." : `Elegí o escribí el alumno ${k + 1}.` };
    alumnos.push({ name: n, phone: str(fd, `customerPhone${suf}`, 30), id: str(fd, `customerId${suf}`) });
  }
  const name =
    alumnos.length === 1
      ? alumnos[0].name
      : `${alumnos.slice(0, -1).map((a) => a.name).join(", ")} y ${alumnos[alumnos.length - 1].name}`;
  const phone = alumnos[0].phone;
  if (!isValidDateStr(date)) return { error: "Fecha inválida." };
  if (startMinutes === null || endRaw === null || endRaw <= startMinutes) {
    return { error: "La hora \"hasta\" tiene que ser después de \"desde\"." };
  }
  if (endRaw - startMinutes < 15 || endRaw - startMinutes > 6 * 60) return { error: "Revisá la duración de la clase." };
  const today = todayInTz(club.timezone);
  if (date < today) return { error: "La fecha ya pasó." };
  const court = await prisma.court.findFirst({ where: { id: courtId, clubId: club.id, active: true } });
  if (!court) return { error: "Cancha no encontrada." };
  const endMinutes = endRaw;

  const ids: (string | null)[] = [];
  for (const a of alumnos) {
    ids.push(await resolveCustomer({ clubId: club.id, customerId: a.id || null, name: a.name, phone: a.phone }));
  }
  if (new Set(ids.filter(Boolean)).size !== ids.filter(Boolean).length) return { error: "Hay un alumno repetido." };
  const customerId = ids[0];
  // Lo que paga cada uno (partes iguales; el resto al primero).
  const parte = Math.floor(priceCents / people / 100) * 100;
  let partes = alumnos.map((_, k) => (k === 0 ? priceCents - parte * (people - 1) : parte));
  // Si el total es el sugerido, cada uno paga lo suyo (ej. uno con descuento).
  try {
    const sug = JSON.parse(String(fd.get("partes") ?? "null")) as unknown;
    if (
      Array.isArray(sug) &&
      sug.length === people &&
      sug.every((x) => Number.isInteger(x) && x >= 0) &&
      (sug as number[]).reduce((a, b) => a + b, 0) === priceCents
    ) {
      partes = sug as number[];
    }
  } catch {
    /* reparto en partes iguales */
  }

  if (semanal) {
    const dias = parseDays(fd);
    const days = dias.length > 0 ? dias : [dayOfWeekOf(date)];
    for (const dayOfWeek of days) {
      const choque = await prisma.recurringBooking.findFirst({
        where: {
          clubId: club.id,
          courtId,
          dayOfWeek,
          active: true,
          startMinutes: { lt: endMinutes },
          endMinutes: { gt: startMinutes },
          OR: [{ validUntil: null }, { validUntil: { gte: dateOnlyUtc(date) } }],
        },
        select: { customerName: true },
      });
      if (choque) return { error: `${DIA_CORTO[dayOfWeek]}: en ese horario ya está el turno fijo de ${choque.customerName}.` };
    }
    const miembros = alumnos
      .map((_, k) => ({ customerId: ids[k], priceCents: partes[k] }))
      .filter((m): m is { customerId: string; priceCents: number } => Boolean(m.customerId));
    for (const dayOfWeek of days) {
      await prisma.recurringBooking.create({
        data: {
          clubId: club.id,
          courtId,
          dayOfWeek,
          startMinutes,
          endMinutes,
          priceCents,
          customerName: name,
          customerPhone: phone || null,
          customerId,
          kind: "CLASS",
          instructor,
          validFrom: dateOnlyUtc(date),
          members: { create: miembros },
        },
      });
    }
  } else {
    const { error } = await validarSlot(club.timezone, courtId, date, startMinutes, endMinutes);
    if (error) return { error };
    await purgeExpiredPending(courtId);
    try {
      await prisma.booking.create({
        data: {
          clubId: club.id,
          courtId,
          startTime: localToUtc(date, startMinutes, club.timezone),
          endTime: localToUtc(date, endMinutes, club.timezone),
          status: "CONFIRMED",
          priceCents,
          customerName: name,
          customerPhone: phone || null,
          customerId: people === 1 ? customerId : null,
          kind: "CLASS",
          instructor,
          ...(people > 1
            ? {
                capacity: people,
                unitPriceCents: parte,
                attendees: {
                  create: alumnos.map((a, k) => ({ name: a.name, phone: a.phone || null, customerId: ids[k], priceCents: partes[k] })),
                },
              }
            : {}),
        },
      });
    } catch {
      return { error: "Ese horario se acaba de ocupar." };
    }
  }
  refresh(slug);
  revalidatePath(`/club/${slug}/panel/reservas/fijos`);
  return {};
}

// ---- Precios ----------------------------------------------------------------------

const centsOrNull = (v: FormDataEntryValue | null) => {
  const c = pesosToCents(v);
  return c > 0 ? c : null;
};

/** Lista de precios de clases particulares (por hora y por persona). */
export async function guardarPreciosClases(fd: FormData): Promise<Result> {
  const slug = str(fd, "slug");
  const { club } = await requireClubAccess(slug, ["OWNER", "ADMIN"]);
  await prisma.club.update({
    where: { id: club.id },
    data: {
      classPrice1Cents: centsOrNull(fd.get("p1")),
      classPrice2Cents: centsOrNull(fd.get("p2")),
      classPrice3Cents: centsOrNull(fd.get("p3")),
    },
  });
  refresh(slug);
  return {};
}

/** Precio especial de un alumno: % de descuento y/o precio fijo por hora individual. */
export async function guardarPrecioEspecial(fd: FormData): Promise<Result> {
  const slug = str(fd, "slug");
  const { club } = await requireClubAccess(slug, ["OWNER", "ADMIN"]);
  const pct = Math.round(Number(str(fd, "discountPct").replace(",", ".")) || 0);
  if (pct < 0 || pct > 100) return { error: "El descuento va de 0 a 100%." };
  const r = await prisma.customer.updateMany({
    where: { id: str(fd, "id"), clubId: club.id },
    data: { discountPct: pct > 0 ? pct : null, privatePriceCents: centsOrNull(fd.get("privatePrice")) },
  });
  if (r.count === 0) return { error: "Alumno no encontrado." };
  revalidatePath(`/club/${slug}/panel/clientes/${str(fd, "id")}`);
  return {};
}

// ---- Un día puntual de una clase fija -------------------------------------------------

/**
 * Guarda lo que pasó un día de una clase fija (particular semanal): quién vino,
 * el monto de ese día (ej. eran 2 y vino 1, se cobra como individual) y si no
 * se dictó (libera la cancha y no suma en la recaudación).
 */
export async function guardarClaseDelDia(fd: FormData): Promise<Result> {
  const slug = str(fd, "slug");
  const { club, user } = await requireClubAccess(slug);
  const fijo = await prisma.recurringBooking.findFirst({
    where: { id: str(fd, "recurringId"), clubId: club.id, kind: "CLASS", groupId: null },
    include: { members: { select: { customerId: true } } },
  });
  if (!fijo) return { error: "Clase no encontrada." };
  const date = str(fd, "date");
  if (!isValidDateStr(date)) return { error: "Fecha inválida." };
  const d = dateOnlyUtc(date);
  if (dayOfWeekOf(date) !== fijo.dayOfWeek || fijo.validFrom > d || (fijo.validUntil && fijo.validUntil < d)) {
    return { error: "Esa clase no se da ese día." };
  }
  const cancelled = fd.get("cancelled") === "1";
  const priceRaw = fd.get("price");
  const priceCents = priceRaw === null || priceRaw === "" ? null : pesosToCents(priceRaw);
  const notes = str(fd, "notes", 300) || null;

  let rows: { customerId: string; status: AttStatus }[] = [];
  try {
    const raw = JSON.parse(String(fd.get("rows") ?? "[]")) as unknown;
    if (!Array.isArray(raw) || raw.length > 10) throw new Error();
    rows = raw
      .map((r) => r as Record<string, unknown>)
      .filter((r) => typeof r.customerId === "string" && ATT_STATUSES.includes(String(r.status) as AttStatus))
      .map((r) => ({ customerId: String(r.customerId), status: String(r.status) as AttStatus }));
  } catch {
    return { error: "Datos inválidos." };
  }
  const ids = [...new Set(rows.map((r) => r.customerId))];
  if (ids.length !== rows.length) return { error: "Hay un alumno repetido." };
  if (ids.length && (await prisma.customer.count({ where: { clubId: club.id, id: { in: ids } } })) !== ids.length) {
    return { error: "Alumno no encontrado." };
  }
  if (!cancelled && rows.length && date > todayInTz(club.timezone)) {
    return { error: "La asistencia se marca el día de la clase o después." };
  }

  await prisma.$transaction(async (tx) => {
    const ses = await tx.classSession.upsert({
      where: { recurringId_date: { recurringId: fijo.id, date: d } },
      create: {
        clubId: club.id,
        recurringId: fijo.id,
        date: d,
        startMinutes: fijo.startMinutes,
        priceCents: cancelled ? 0 : priceCents,
        cancelled,
        notes,
        createdBy: user.email ?? null,
      },
      update: { priceCents: cancelled ? 0 : priceCents, cancelled, notes },
    });
    await tx.attendance.deleteMany({ where: { sessionId: ses.id } });
    if (!cancelled && rows.length) {
      await tx.attendance.createMany({
        data: rows.map((r) => ({ sessionId: ses.id, customerId: r.customerId, status: r.status, debits: false })),
      });
    }
  });
  refresh(slug);
  revalidatePath(`/club/${slug}/panel/recaudacion`);
  return {};
}

/** Vuelve ese día a como era (monto normal, sin asistencia cargada). */
export async function restaurarClaseDelDia(fd: FormData) {
  const slug = str(fd, "slug");
  const { club } = await requireClubAccess(slug);
  const date = str(fd, "date");
  if (!isValidDateStr(date)) return;
  await prisma.classSession.deleteMany({
    where: { clubId: club.id, recurringId: str(fd, "recurringId"), date: dateOnlyUtc(date) },
  });
  refresh(slug);
  revalidatePath(`/club/${slug}/panel/recaudacion`);
  redirect(`/club/${slug}/panel/clases/clase/${str(fd, "recurringId")}?fecha=${date}&r=${Date.now()}`);
}

// ---- Nueva clase (formulario único) ------------------------------------------------

/** Crea una particular (1 a 3 alumnos) o un grupo, según `tipo`. */
export async function crearClase(fd: FormData): Promise<Result> {
  const slug = str(fd, "slug");
  const { club } = await requireClubAccess(slug);
  const date = str(fd, "date");
  if (!isValidDateStr(date)) return { error: "Elegí el día." };

  if (str(fd, "tipo") !== "grupo") {
    const r = await crearParticular(fd);
    if (r.error) return r;
    redirect(`/club/${slug}/panel/clases?fecha=${date}`);
  }

  const court = await prisma.court.findFirst({ where: { id: str(fd, "courtId"), clubId: club.id, active: true } });
  if (!court) return { error: "Elegí la cancha." };
  const dias = parseDays(fd);
  const days = dias.length > 0 ? dias : [dayOfWeekOf(date)];
  fd.set("sport", court.sport);
  fd.set("horarios", JSON.stringify([{ days, start: str(fd, "start"), end: str(fd, "end"), courtId: court.id }]));
  return crearGrupo(fd);
}

// ---- Alumnos de una clase fija y alta rápida --------------------------------------

/** Crea un alumno con solo el nombre (y teléfono opcional) y lo devuelve. */
export async function crearAlumnoRapido(
  slug: string,
  name: string,
  phone?: string,
): Promise<{ id: string; name: string; phone: string | null } | { error: string }> {
  const { club } = await requireClubAccess(slug);
  const id = await resolveCustomer({ clubId: club.id, name: String(name ?? ""), phone: String(phone ?? "") });
  if (!id) return { error: "Escribí el nombre." };
  const c = await prisma.customer.findUniqueOrThrow({ where: { id }, select: { id: true, name: true, phone: true } });
  refresh(slug);
  return c;
}

/** Arma "Ana", "Ana y Beto", "Ana, Beto y Caro" con los alumnos de la clase fija. */
async function renombrarFijo(id: string) {
  const ms = await prisma.recurringMember.findMany({
    where: { recurringId: id },
    orderBy: { id: "asc" },
    include: { customer: { select: { id: true, name: true, phone: true } } },
  });
  if (ms.length === 0) return;
  const ns = ms.map((m) => m.customer.name);
  const name = ns.length === 1 ? ns[0] : `${ns.slice(0, -1).join(", ")} y ${ns[ns.length - 1]}`;
  await prisma.recurringBooking.update({
    where: { id },
    data: { customerName: name.slice(0, 120), customerId: ms[0].customer.id, customerPhone: ms[0].customer.phone },
  });
}

async function fijoDeClase(clubId: string, id: string) {
  return prisma.recurringBooking.findFirst({ where: { id, clubId, kind: "CLASS", groupId: null } });
}

/** Suma un alumno a una clase fija (para todas las semanas). */
export async function agregarAlumnoFijo(fd: FormData): Promise<Result> {
  const slug = str(fd, "slug");
  const { club } = await requireClubAccess(slug);
  const fijo = await fijoDeClase(club.id, str(fd, "recurringId"));
  if (!fijo) return { error: "Clase no encontrada." };
  const customerId = await resolveCustomer({
    clubId: club.id,
    customerId: str(fd, "customerId") || null,
    name: str(fd, "customerName", 80),
    phone: str(fd, "customerPhone", 30),
  });
  if (!customerId) return { error: "Escribí el nombre del alumno." };
  // Si la clase venía sin lista de alumnos, primero se anota al titular.
  const n = await prisma.recurringMember.count({ where: { recurringId: fijo.id } });
  if (n === 0 && fijo.customerId && fijo.customerId !== customerId) {
    await prisma.recurringMember.create({ data: { recurringId: fijo.id, customerId: fijo.customerId } });
  }
  await prisma.recurringMember.upsert({
    where: { recurringId_customerId: { recurringId: fijo.id, customerId } },
    create: { recurringId: fijo.id, customerId },
    update: {},
  });
  await renombrarFijo(fijo.id);
  refresh(slug);
  revalidatePath(`/club/${slug}/panel/reservas`, "layout");
  return {};
}

/** Saca un alumno de una clase fija (de acá en adelante). */
export async function quitarAlumnoFijo(fd: FormData) {
  const slug = str(fd, "slug");
  const { club } = await requireClubAccess(slug);
  const fijo = await fijoDeClase(club.id, str(fd, "recurringId"));
  if (!fijo) return;
  const customerId = str(fd, "customerId");
  const n = await prisma.recurringMember.count({ where: { recurringId: fijo.id } });
  if (n <= 1) return; // siempre queda al menos uno
  await prisma.recurringMember.deleteMany({ where: { recurringId: fijo.id, customerId } });
  await renombrarFijo(fijo.id);
  refresh(slug);
  revalidatePath(`/club/${slug}/panel/reservas`, "layout");
}
