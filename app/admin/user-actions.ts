"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { auth, requireSuperadmin, unstable_update, IMPERSONATION_MS } from "@/lib/auth";
import { createClubInvite } from "@/lib/invites";
import { appUrl } from "@/lib/email-template";
import type { Prisma } from "@/lib/generated/prisma/client";

// Acciones de plataforma del superadmin sobre usuarios. Todas quedan en AuditLog.

/** Cookie NO sensible (solo para mostrar el banner "Estás viendo como…"). */
const IMP_COOKIE = "mc_imp";

async function audit(
  actor: { id?: string | null; email?: string | null },
  action: string,
  target?: { id?: string | null; email?: string | null } | null,
  meta?: Prisma.InputJsonValue,
) {
  await prisma.auditLog.create({
    data: {
      actorId: actor.id ?? null,
      actorEmail: actor.email ?? "?",
      action,
      targetId: target?.id ?? null,
      targetEmail: target?.email ?? null,
      meta: meta ?? undefined,
    },
  });
}

// ---- Suplantar identidad ---------------------------------------------------

export async function suplantarUsuario(formData: FormData) {
  const me = await requireSuperadmin();
  const session = await auth();
  if (session?.impersonator) redirect("/admin/usuarios?error=ya-suplantando");

  const id = String(formData.get("userId") ?? "");
  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) redirect("/admin/usuarios?error=no-existe");
  if (target.id === me.id || target.role === "SUPERADMIN") {
    redirect("/admin/usuarios?error=no-superadmin");
  }
  if (target.blockedAt) redirect("/admin/usuarios?error=bloqueado");

  // El jwt callback vuelve a validar todo (rol real en DB, objetivo, etc.).
  const nueva = await unstable_update({ impersonate: target.id } as never);
  if (nueva?.user?.id !== target.id) redirect("/admin/usuarios?error=no-se-pudo");

  await audit(me, "IMPERSONATE_START", target);
  (await cookies()).set(IMP_COOKIE, target.email, {
    path: "/",
    sameSite: "lax",
    secure: appUrl().startsWith("https://"),
    maxAge: IMPERSONATION_MS / 1000,
  });
  redirect("/post-login");
}

/** Vuelve a la cuenta del superadmin. La puede llamar la sesión suplantada. */
export async function dejarDeSuplantar() {
  const session = await auth();
  (await cookies()).delete(IMP_COOKIE);
  if (!session?.impersonator) redirect("/");

  const target = { id: session.user.id, email: session.user.email };
  const me = await unstable_update({ stopImpersonation: true } as never);
  await audit({ id: me?.user?.id, email: session.impersonator.email }, "IMPERSONATE_STOP", target);
  redirect("/admin/usuarios");
}

// ---- Bloquear / eliminar ----------------------------------------------------

async function cargarObjetivo(formData: FormData, meId: string) {
  const id = String(formData.get("userId") ?? "");
  const target = await prisma.user.findUnique({
    where: { id },
    include: { memberships: { where: { role: "OWNER" }, select: { clubId: true } } },
  });
  if (!target) redirect("/admin/usuarios?error=no-existe");
  if (target.id === meId || target.role === "SUPERADMIN") {
    redirect("/admin/usuarios?error=no-superadmin");
  }
  return target;
}

export async function bloquearUsuario(formData: FormData) {
  const me = await requireSuperadmin();
  const target = await cargarObjetivo(formData, me.id);
  const motivo = String(formData.get("motivo") ?? "").trim().slice(0, 300) || null;

  await prisma.user.update({
    where: { id: target.id },
    // sessionVersion++ → lo saca de todas sus sesiones abiertas.
    data: { blockedAt: new Date(), sessionVersion: { increment: 1 } },
  });
  await prisma.pushSubscription.deleteMany({ where: { userId: target.id } });
  await audit(me, "USER_BLOCK", target, { motivo });
  revalidatePath("/admin/usuarios");
}

export async function desbloquearUsuario(formData: FormData) {
  const me = await requireSuperadmin();
  const target = await cargarObjetivo(formData, me.id);
  await prisma.user.update({ where: { id: target.id }, data: { blockedAt: null } });
  await audit(me, "USER_UNBLOCK", target);
  revalidatePath("/admin/usuarios");
}

export async function eliminarUsuario(formData: FormData) {
  const me = await requireSuperadmin();
  const target = await cargarObjetivo(formData, me.id);

  // Confirmación: hay que escribir el email exacto.
  const confirmacion = String(formData.get("confirm") ?? "").trim().toLowerCase();
  if (confirmacion !== target.email.toLowerCase()) {
    redirect(`/admin/usuarios?error=confirmar&q=${encodeURIComponent(target.email)}`);
  }
  // No dejar clubes sin dueño: primero reasignar desde /admin/clubes.
  if (target.memberships.length > 0) {
    redirect(`/admin/usuarios?error=es-duenio&q=${encodeURIComponent(target.email)}`);
  }

  const ahora = new Date();
  const [turnos] = await prisma.$transaction([
    // Libera sus turnos futuros sin seña cobrada (los pasados quedan como
    // historial del club, sin el usuario).
    prisma.booking.deleteMany({
      where: {
        userId: target.id,
        startTime: { gt: ahora },
        OR: [{ paymentId: null }, { payment: { status: { not: "APPROVED" } } }],
      },
    }),
    prisma.emailCode.deleteMany({ where: { email: target.email } }),
    prisma.user.delete({ where: { id: target.id } }),
  ]);
  await audit(me, "USER_DELETE", target, { turnosLiberados: turnos.count });
  revalidatePath("/admin/usuarios");
  redirect("/admin/usuarios?ok=eliminado");
}

// ---- Invitaciones para dar de alta clubes ------------------------------------

export type InviteState = { link?: string; error?: string };

export async function crearInvitacion(_prev: InviteState, formData: FormData): Promise<InviteState> {
  const me = await requireSuperadmin();
  const note = String(formData.get("note") ?? "").trim().slice(0, 200) || null;
  const days = Math.min(60, Math.max(1, Math.round(Number(formData.get("days") ?? 14)) || 14));
  const { token, invite } = await createClubInvite(me.email ?? me.id, note, days);
  await audit(me, "CLUB_INVITE_CREATE", null, { inviteId: invite.id, note, days });
  revalidatePath("/admin/invitaciones");
  const base = appUrl();
  return { link: `${base}/registrar-club?invite=${token}` };
}

export async function revocarInvitacion(formData: FormData) {
  const me = await requireSuperadmin();
  const id = String(formData.get("id") ?? "");
  await prisma.clubInvite.updateMany({
    where: { id, usedAt: null },
    data: { expires: new Date() },
  });
  await audit(me, "CLUB_INVITE_REVOKE", null, { inviteId: id });
  revalidatePath("/admin/invitaciones");
}
