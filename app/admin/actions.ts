"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { requireSuperadmin } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { sendClubInviteEmail } from "@/lib/email";
import { appUrl } from "@/lib/email-template";
import { isValidEmail, normEmail } from "@/lib/otp";
import { RESERVED_SUBDOMAINS } from "@/lib/tenant";

const ROLES = ["OWNER", "ADMIN", "STAFF"] as const;
type Role = (typeof ROLES)[number];

const STATUSES = ["TRIALING", "ACTIVE", "PAST_DUE", "CANCELLED"] as const;
type Status = (typeof STATUSES)[number];

const SPORTS = ["PADEL", "TENIS", "FUTBOL", "OTRO"] as const;
type Sport = (typeof SPORTS)[number];

/** Manda (o reenvía) el mail de invitación al panel del club. */
async function invitar(userId: string, clubId: string): Promise<boolean> {
  const m = await prisma.membership.findUnique({
    where: { userId_clubId: { userId, clubId } },
    include: {
      club: { select: { name: true, slug: true } },
      user: { select: { email: true, passwordHash: true, accounts: { select: { id: true } } } },
    },
  });
  if (!m) return false;
  const dest = `/club/${m.club.slug}/panel`;
  const tieneCuenta = !!m.user.passwordHash || m.user.accounts.length > 0;
  const base = appUrl();
  const url = tieneCuenta
    ? `${base}/ingresar?callbackUrl=${encodeURIComponent(dest)}`
    : `${base}/registrarse?email=${encodeURIComponent(m.user.email)}&callbackUrl=${encodeURIComponent(dest)}`;
  return sendClubInviteEmail({ to: m.user.email, clubName: m.club.name, role: m.role, url, tieneCuenta });
}

/** Agrega (o cambia el rol de) un miembro y le manda la invitación por mail. */
async function agregarMiembro(clubId: string, emailRaw: string, role: Role, enviar: boolean) {
  const email = normEmail(emailRaw);
  const existente = await prisma.user.findUnique({ where: { email }, select: { role: true } });
  if (existente?.role === "SUPERADMIN") return { user: null, enviado: false, esSuper: true as const };
  const user = await prisma.user.upsert({
    where: { email },
    update: {},
    create: { email, name: email.split("@")[0] },
  });
  await prisma.membership.upsert({
    where: { userId_clubId: { userId: user.id, clubId } },
    update: { role },
    create: { userId: user.id, clubId, role },
  });
  const enviado = enviar ? await invitar(user.id, clubId) : false;
  return { user, enviado, esSuper: false as const };
}

export async function crearClubAdmin(formData: FormData) {
  const me = await requireSuperadmin();
  const nombre = String(formData.get("nombre") ?? "").trim().slice(0, 80);
  const slug = String(formData.get("slug") ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "");
  const ciudad = String(formData.get("ciudad") ?? "").trim().slice(0, 80);
  const sports = formData
    .getAll("sports")
    .map(String)
    .filter((x): x is Sport => (SPORTS as readonly string[]).includes(x));
  const adminEmail = normEmail(String(formData.get("adminEmail") ?? ""));
  const roleRaw = String(formData.get("adminRole") ?? "OWNER");
  const role: Role = (ROLES as readonly string[]).includes(roleRaw) ? (roleRaw as Role) : "OWNER";

  if (nombre.length < 2) redirect("/admin?error=nombre");
  if (!/^[a-z0-9](?:[a-z0-9-]{1,30})[a-z0-9]$/.test(slug) || RESERVED_SUBDOMAINS.has(slug)) {
    redirect("/admin?error=slug");
  }
  if (adminEmail && !isValidEmail(adminEmail)) redirect("/admin?error=email");
  if (await prisma.club.findUnique({ where: { slug } })) redirect("/admin?error=slug-taken");

  const club = await prisma.club.create({
    data: {
      name: nombre,
      slug,
      city: ciudad || null,
      sports: sports.length ? sports : ["PADEL"],
      subscriptionStatus: "TRIALING",
      subscription: { create: { plan: "FREE", status: "TRIALING" } },
    },
  });
  await audit(me, "CLUB_CREATE", null, { clubId: club.id, slug });

  let q = "creado=1";
  if (adminEmail) {
    const { user, enviado, esSuper } = await agregarMiembro(club.id, adminEmail, role, true);
    if (esSuper) {
      q += "&error=superadmin";
    } else {
      await audit(me, "MEMBER_INVITE", user, { clubId: club.id, role, mail: enviado });
      q += `&invitado=${encodeURIComponent(adminEmail)}&mail=${enviado ? 1 : 0}`;
    }
  }
  revalidatePath("/admin");
  redirect(`/admin/clubes/${club.id}?${q}`);
}

export async function asignarMiembro(formData: FormData) {
  const me = await requireSuperadmin();
  const clubId = String(formData.get("clubId"));
  const email = normEmail(String(formData.get("email") ?? ""));
  const roleRaw = String(formData.get("role") ?? "STAFF");
  const role: Role = (ROLES as readonly string[]).includes(roleRaw)
    ? (roleRaw as Role)
    : "STAFF";
  const enviar = formData.get("enviar") === "on";
  if (!isValidEmail(email)) redirect(`/admin/clubes/${clubId}?error=email`);
  if (!(await prisma.club.findUnique({ where: { id: clubId }, select: { id: true } }))) {
    redirect("/admin");
  }

  const { user, enviado, esSuper } = await agregarMiembro(clubId, email, role, enviar);
  if (esSuper) redirect(`/admin/clubes/${clubId}?error=superadmin`);
  await audit(me, "MEMBER_INVITE", user, { clubId, role, mail: enviado });
  revalidatePath(`/admin/clubes/${clubId}`);
  redirect(
    `/admin/clubes/${clubId}?invitado=${encodeURIComponent(email)}${enviar ? `&mail=${enviado ? 1 : 0}` : ""}`,
  );
}

export async function reenviarInvitacion(formData: FormData) {
  const me = await requireSuperadmin();
  const clubId = String(formData.get("clubId"));
  const membershipId = String(formData.get("membershipId"));
  const m = await prisma.membership.findFirst({
    where: { id: membershipId, clubId },
    include: { user: { select: { id: true, email: true } } },
  });
  if (!m) redirect(`/admin/clubes/${clubId}`);
  const enviado = await invitar(m.userId, clubId);
  await audit(me, "MEMBER_INVITE_RESEND", m.user, { clubId, mail: enviado });
  redirect(`/admin/clubes/${clubId}?invitado=${encodeURIComponent(m.user.email)}&mail=${enviado ? 1 : 0}`);
}

export async function quitarMiembro(formData: FormData) {
  await requireSuperadmin();
  const clubId = String(formData.get("clubId"));
  const membershipId = String(formData.get("membershipId"));
  await prisma.membership.deleteMany({ where: { id: membershipId, clubId } });
  revalidatePath(`/admin/clubes/${clubId}`);
}

export async function cambiarEstadoSuscripcion(formData: FormData) {
  await requireSuperadmin();
  const clubId = String(formData.get("clubId"));
  const statusRaw = String(formData.get("status") ?? "");
  if (!(STATUSES as readonly string[]).includes(statusRaw)) return;
  const status = statusRaw as Status;

  await prisma.club.update({
    where: { id: clubId },
    data: { subscriptionStatus: status },
  });
  await prisma.subscription.updateMany({ where: { clubId }, data: { status } });
  revalidatePath(`/admin/clubes/${clubId}`);
  revalidatePath(`/admin`);
}

/** SUPERADMIN habilita/deshabilita los medios de pago disponibles para el club. */
export async function cambiarMediosPago(formData: FormData) {
  await requireSuperadmin();
  const clubId = String(formData.get("clubId"));
  const mpEnabled = formData.get("mpEnabled") === "on";
  const whatsappEnabled = formData.get("whatsappEnabled") === "on";

  await prisma.club.update({
    where: { id: clubId },
    data: { mpEnabled, whatsappEnabled },
  });
  revalidatePath(`/admin/clubes/${clubId}`);
}

export async function marcarConsulta(formData: FormData) {
  await requireSuperadmin();
  const id = String(formData.get("id") ?? "");
  const handled = formData.get("handled") === "true";
  await prisma.contactRequest.updateMany({ where: { id }, data: { handled: !handled } });
  revalidatePath("/admin/consultas");
}

// ---- Diagnóstico de mails (Resend) ----------------------------------------

export type MailTestState = { ok?: boolean; msg?: string };

export async function probarMail(): Promise<MailTestState> {
  const me = await requireSuperadmin();
  const { sendEmailDetailed } = await import("@/lib/email");
  const { emailLayout, p } = await import("@/lib/email-template");
  if (!me.email) return { ok: false, msg: "Tu usuario no tiene email." };
  const r = await sendEmailDetailed({
    to: me.email,
    subject: "Prueba de mail de MiCancha ✅",
    html: emailLayout({
      preheader: "Si ves esto, los mails funcionan.",
      eyebrow: "Diagnóstico",
      title: "¡Los mails funcionan!",
      body: p("Este es un mail de prueba enviado desde el panel de superadmin."),
    }),
  });
  if (r.ok) return { ok: true, msg: `Resend lo aceptó (id ${r.id ?? "?"}). Revisá tu bandeja (y spam).` };
  return { ok: false, msg: `${r.status ? `Resend respondió ${r.status}: ` : ""}${r.error}` };
}

/** SUPERADMIN edita los datos del club (nombre, dirección, ciudad, teléfono). */
export async function editarDatosClub(formData: FormData) {
  const admin = await requireSuperadmin();
  const clubId = String(formData.get("clubId") ?? "");
  const name = String(formData.get("name") ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
  const opt = (k: string, max: number) => String(formData.get(k) ?? "").trim().slice(0, max) || null;

  const club = await prisma.club.findUnique({ where: { id: clubId }, select: { name: true, slug: true } });
  if (!club) return;
  if (name.length < 2) redirect(`/admin/clubes/${clubId}?error=nombre`);

  await prisma.club.update({
    where: { id: clubId },
    data: { name, address: opt("address", 120), city: opt("city", 60), phone: opt("phone", 30) },
  });
  if (club.name !== name) {
    await audit(admin, "CLUB_RENAME", null, { clubId, antes: club.name, ahora: name });
  }
  revalidatePath("/admin");
  revalidatePath(`/club/${club.slug}`, "layout");
  redirect(`/admin/clubes/${clubId}?guardado=1`);
}
