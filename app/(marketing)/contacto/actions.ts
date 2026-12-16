"use server";

import { headers } from "next/headers";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/email";
import { sendPushToUsers } from "@/lib/push";
import { isValidEmail, normEmail } from "@/lib/otp";

export type ContactState = { error?: string; ok?: boolean };

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Consulta de un club interesado: se guarda, se avisa por mail y push a los superadmins. */
export async function solicitarInformacion(_prev: ContactState, fd: FormData): Promise<ContactState> {
  // Honeypot anti-bots: campo oculto que una persona no completa.
  if (String(fd.get("website") ?? "").trim()) return { ok: true };

  const name = String(fd.get("name") ?? "").trim().slice(0, 120);
  const club = String(fd.get("club") ?? "").trim().slice(0, 120);
  const city = String(fd.get("city") ?? "").trim().slice(0, 120);
  const phone = String(fd.get("phone") ?? "").trim().slice(0, 40);
  const email = normEmail(String(fd.get("email") ?? ""));
  const courtsRaw = Math.round(Number(fd.get("courts") ?? 0));
  const courts = Number.isFinite(courtsRaw) && courtsRaw > 0 ? Math.min(courtsRaw, 200) : null;
  const message = String(fd.get("message") ?? "").trim().slice(0, 2000);

  if (name.length < 2) return { error: "Poné tu nombre." };
  if (club.length < 2) return { error: "Poné el nombre del club." };
  if (!isValidEmail(email)) return { error: "El email no es válido." };
  if (!phone) return { error: "Dejanos un teléfono o WhatsApp para contactarte." };

  // Límite simple: máx. 3 consultas por email por hora.
  const recientes = await prisma.contactRequest.count({
    where: { email, createdAt: { gte: new Date(Date.now() - 60 * 60 * 1000) } },
  });
  if (recientes >= 3) return { ok: true };

  const req = await prisma.contactRequest.create({
    data: { name, club, city: city || null, phone, email, courts, message: message || null },
  });

  const host = (await headers()).get("host") ?? "";
  after(async () => {
    const superEmails = (process.env.SUPERADMIN_EMAILS ?? "")
      .split(",")
      .map((e) => e.trim())
      .filter(Boolean);
    const supers = await prisma.user.findMany({ where: { role: "SUPERADMIN" }, select: { id: true, email: true } });
    const destinatarios = [...new Set([...superEmails, ...supers.map((u) => u.email)])];
    const base = process.env.AUTH_URL ?? (host ? `https://${host}` : "");

    if (destinatarios.length > 0) {
      const fila = (l: string, v: string | null | number) =>
        v ? `<tr><td style="padding:5px 0;color:#64748b;width:110px">${l}</td><td style="padding:5px 0;font-weight:bold">${esc(String(v))}</td></tr>` : "";
      await sendEmail({
        to: destinatarios,
        replyTo: email,
        subject: `Nueva consulta: ${club}${city ? ` (${city})` : ""}`,
        html: `<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;background:#f4f6f8;margin:0">
          <div style="max-width:520px;margin:24px auto;background:#fff;border-radius:12px;padding:28px;color:#0f172a">
            <h1 style="margin:0 0 16px;font-size:20px">Nueva solicitud de información</h1>
            <table style="width:100%;border-collapse:collapse;font-size:14px">
              ${fila("Nombre", name)}${fila("Club", club)}${fila("Ciudad", city)}
              ${fila("Teléfono", phone)}${fila("Email", email)}${fila("Canchas", courts)}
            </table>
            ${message ? `<p style="margin:16px 0 0;font-size:14px;white-space:pre-wrap">${esc(message)}</p>` : ""}
            <p style="margin:20px 0 0;font-size:13px;color:#64748b">Respondé este mail para contestarle directo.
            ${base ? `<br><a href="${base}/admin/consultas">Ver todas las consultas</a>` : ""}</p>
          </div></body></html>`,
      });
    }
    await sendPushToUsers(
      supers.map((u) => u.id),
      { title: `Nueva consulta · ${club}`, body: `${name} · ${phone}`, url: "/admin/consultas", tag: `lead-${req.id}` },
    );
  });

  return { ok: true };
}
