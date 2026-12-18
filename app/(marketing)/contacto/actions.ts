"use server";

import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/email";
import { sendPushToUsers } from "@/lib/push";
import { isValidEmail, normEmail } from "@/lib/otp";
import { emailLayout, details, esc, appUrl } from "@/lib/email-template";
import { hit, clientIp, HOUR } from "@/lib/rate-limit";

export type ContactState = {
  error?: string;
  ok?: boolean;
  /** Texto armado con lo que completó, para seguir por WhatsApp/mail. */
  resumen?: string;
};


/** Consulta de un club interesado: se guarda, se avisa por mail y push a los superadmins. */
export async function solicitarInformacion(_prev: ContactState, fd: FormData): Promise<ContactState> {
  // Honeypot anti-bots: campo oculto que una persona no completa.
  if (String(fd.get("website") ?? "").trim()) return { ok: true };
  // Anti-bots: el formulario lo completa una persona en la página (con JS),
  // y tarda al menos unos segundos. A los robots se les responde "ok" sin guardar.
  const elapsed = Number(fd.get("elapsed"));
  if (!Number.isFinite(elapsed) || elapsed < 3000) return { ok: true };

  const name = String(fd.get("name") ?? "").trim().slice(0, 120);
  const club = String(fd.get("club") ?? "").trim().slice(0, 120);
  const city = String(fd.get("city") ?? "").trim().slice(0, 120);
  const phone = String(fd.get("phone") ?? "").trim().slice(0, 40);
  const email = normEmail(String(fd.get("email") ?? ""));
  const courtsRaw = Math.round(Number(fd.get("courts") ?? 0));
  const courts = Number.isFinite(courtsRaw) && courtsRaw > 0 ? Math.min(courtsRaw, 200) : null;
  const message = String(fd.get("message") ?? "").trim().slice(0, 2000);

  // Links en nombre/club/ciudad (o un mensaje lleno de links) = spam.
  const LINK = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|website|ru|xyz|top|info|io|link)\b)/i;
  if ([name, club, city].some((v) => LINK.test(v))) {
    return { error: "Sacá los links del nombre, club o ciudad." };
  }
  if ((message.match(/https?:\/\//gi) ?? []).length > 1) return { ok: true };

  if (name.length < 2) return { error: "Poné tu nombre." };
  if (club.length < 2) return { error: "Poné el nombre del club." };
  if (!isValidEmail(email)) return { error: "El email no es válido." };
  if (!phone) return { error: "Dejanos un teléfono o WhatsApp para contactarte." };

  // Límites: por IP (rotar emails no sirve) y por email.
  if (!hit(`contact-ip:${await clientIp()}`, 5, HOUR)) {
    return { error: "Recibimos varias consultas desde tu conexión. Probá de nuevo más tarde o escribinos por WhatsApp." };
  }
  const recientes = await prisma.contactRequest.count({
    where: { email, createdAt: { gte: new Date(Date.now() - 60 * 60 * 1000) } },
  });
  const armarResumen = () =>
    [
      `Hola! Quiero saber más de MiCancha 🎾 Soy ${name}, del club ${club}${city ? ` (${city})` : ""}.`,
      courts ? `Tenemos ${courts} cancha(s).` : "",
      message ? `\n${message}` : "",
      `\nMi contacto: ${phone} · ${email}`,
    ]
      .filter(Boolean)
      .join(" ")
      .trim();
  if (recientes >= 3) return { ok: true, resumen: armarResumen() };

  const req = await prisma.contactRequest.create({
    data: { name, club, city: city || null, phone, email, courts, message: message || null },
  });

  after(async () => {
    const superEmails = (process.env.SUPERADMIN_EMAILS ?? "")
      .split(",")
      .map((e) => e.trim())
      .filter(Boolean);
    const supers = await prisma.user.findMany({ where: { role: "SUPERADMIN" }, select: { id: true, email: true } });
    const destinatarios = [...new Set([...superEmails, ...supers.map((u) => u.email)])];
    const base = appUrl(); // nunca el Host del request (se puede falsificar)

    if (destinatarios.length > 0) {
      await sendEmail({
        to: destinatarios,
        replyTo: email,
        subject: `Nueva consulta: ${club}${city ? ` (${city})` : ""}`,
        html: emailLayout({
          preheader: `${name} · ${club}${city ? ` · ${city}` : ""} · ${phone}`,
          eyebrow: "Nuevo lead",
          title: "Un club quiere sumarse a MiCancha",
          body:
            details([
              ["Nombre", esc(name)],
              ["Club", esc(club)],
              ["Ciudad", city && esc(city)],
              ["Teléfono", esc(phone)],
              ["Email", esc(email)],
              ["Canchas", courts ? String(courts) : null],
            ]) +
            (message
              ? `<div style="margin:16px 0 0;padding:14px 16px;border-left:4px solid #c2e636;background:#f8fafc;border-radius:8px;white-space:pre-wrap;font-size:14px">${esc(message)}</div>`
              : ""),
          cta: base ? { label: "Ver todas las consultas", url: `${base}/admin/consultas` } : undefined,
          footnote: "Respondé este mail para contestarle directo.",
        }),
      });
    }
    await sendPushToUsers(
      supers.map((u) => u.id),
      { title: `Nueva consulta · ${club}`, body: `${name} · ${phone}`, url: "/admin/consultas", tag: `lead-${req.id}` },
    );
  });

  return { ok: true, resumen: armarResumen() };
}
