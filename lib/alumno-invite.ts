import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";

// Invitación de un alumno a la app para ver su pack y sus clases. El link
// lleva el token en claro; en la DB solo queda su hash. Un solo uso.

const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
export const ALUMNO_INVITE_DAYS = 30;

export async function crearInvitacionAlumno(customerId: string) {
  const token = crypto.randomBytes(24).toString("base64url");
  await prisma.customer.update({
    where: { id: customerId },
    data: {
      inviteTokenHash: sha(token),
      inviteExpires: new Date(Date.now() + ALUMNO_INVITE_DAYS * 24 * 60 * 60 * 1000),
      inviteSentAt: new Date(),
    },
  });
  return token;
}

/** Alumno con invitación vigente para ese token (y sin cuenta vinculada), o null. */
export async function buscarInvitacionAlumno(token: string | undefined | null) {
  if (!token || token.length > 100) return null;
  return prisma.customer.findFirst({
    where: { inviteTokenHash: sha(token), inviteExpires: { gt: new Date() }, userId: null },
    include: { club: { select: { id: true, name: true, slug: true } } },
  });
}

/**
 * Vincula la cuenta al alumno invitado. Si esa cuenta ya tenía una ficha en el
 * club (ej. "jugador" por haber reservado online), se une a la del alumno:
 * reservas, packs y asistencias pasan a la ficha del alumno.
 */
export async function aceptarInvitacionAlumno(token: string, user: { id: string; email?: string | null }) {
  const alumno = await buscarInvitacionAlumno(token);
  if (!alumno) return { error: "La invitación no es válida o ya venció. Pedile al club una nueva." as const };

  await prisma.$transaction(async (tx) => {
    // Consumir el token primero (si dos pestañas aceptan a la vez, gana una).
    const { count } = await tx.customer.updateMany({
      where: { id: alumno.id, inviteTokenHash: sha(token), userId: null },
      data: { inviteTokenHash: null, inviteExpires: null },
    });
    if (count !== 1) throw new Error("INVITE_USED");

    const previa = await tx.customer.findFirst({
      where: { clubId: alumno.clubId, userId: user.id, id: { not: alumno.id } },
      select: { id: true },
    });
    if (previa) await fusionarFichas(tx, previa.id, alumno.id);
    await tx.customer.update({
      where: { id: alumno.id },
      data: { userId: user.id, email: alumno.email ?? user.email?.toLowerCase() ?? null },
    });
  });
  return { ok: true as const, club: alumno.club };
}

/**
 * Junta dos fichas de la misma persona: todo lo de `from` (reservas, turnos
 * fijos, packs, grupos, asistencia) pasa a `to` y `from` se borra. Si `to` no
 * tiene cuenta, datos de contacto o precio especial, se toman de `from`.
 */
export async function fusionarFichas(tx: Prisma.TransactionClient, from: string, to: string) {
  if (from === to) return;
  const [a, b] = await Promise.all([
    tx.customer.findUniqueOrThrow({ where: { id: from } }),
    tx.customer.findUniqueOrThrow({ where: { id: to } }),
  ]);
  if (a.clubId !== b.clubId) throw new Error("CLUB_MISMATCH");
  await tx.booking.updateMany({ where: { customerId: from }, data: { customerId: to } });
  await tx.recurringBooking.updateMany({ where: { customerId: from }, data: { customerId: to } });
  await tx.classAttendee.updateMany({ where: { customerId: from }, data: { customerId: to } });
  await tx.studentPack.updateMany({ where: { customerId: from }, data: { customerId: to } });
  // Filas únicas por (grupo|clase, persona): si ya estaba en las dos, queda la de `to`.
  const grupos = await tx.groupMember.findMany({ where: { customerId: to }, select: { groupId: true } });
  await tx.groupMember.deleteMany({ where: { customerId: from, groupId: { in: grupos.map((g) => g.groupId) } } });
  await tx.groupMember.updateMany({ where: { customerId: from }, data: { customerId: to } });
  const ses = await tx.attendance.findMany({ where: { customerId: to }, select: { sessionId: true } });
  await tx.attendance.deleteMany({ where: { customerId: from, sessionId: { in: ses.map((s) => s.sessionId) } } });
  await tx.attendance.updateMany({ where: { customerId: from }, data: { customerId: to } });
  const fijos = await tx.recurringMember.findMany({ where: { customerId: to }, select: { recurringId: true } });
  await tx.recurringMember.deleteMany({ where: { customerId: from, recurringId: { in: fijos.map((f) => f.recurringId) } } });
  await tx.recurringMember.updateMany({ where: { customerId: from }, data: { customerId: to } });
  await tx.customer.delete({ where: { id: from } });
  await tx.customer.update({
    where: { id: to },
    data: {
      userId: b.userId ?? a.userId,
      phone: b.phone ?? a.phone,
      phoneDigits: b.phoneDigits ?? a.phoneDigits,
      email: b.email ?? a.email,
      notes: b.notes ?? a.notes,
      discountPct: b.discountPct ?? a.discountPct,
      privatePriceCents: b.privatePriceCents ?? a.privatePriceCents,
      ...(b.type === "JUGADOR" && a.type === "ALUMNO" ? { type: "ALUMNO" as const } : {}),
    },
  });
}
