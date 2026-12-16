import { prisma } from "@/lib/prisma";
import { formatCents } from "@/lib/slots";
import { sendPushToUsers } from "@/lib/push";

// Envío de mails transaccionales con Resend (https://resend.com), por su API
// HTTP (sin dependencias). Si falta RESEND_API_KEY, no se envía nada y la app
// sigue funcionando igual (solo se loguea).
//
//   RESEND_API_KEY="re_..."
//   EMAIL_FROM="Reservas <reservas@tudominio.com>"   (dominio verificado en Resend)

type Mail = { to: string | string[]; subject: string; html: string; replyTo?: string };

export async function sendEmail(mail: Mail): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!key || !from) {
    console.info("[email] sin RESEND_API_KEY/EMAIL_FROM, no se envía:", mail.subject);
    return false;
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: mail.to,
        subject: mail.subject,
        html: mail.html,
        ...(mail.replyTo ? { reply_to: mail.replyTo } : {}),
      }),
    });
    if (!res.ok) {
      console.error("[email] Resend", res.status, await res.text());
      return false;
    }
    return true;
  } catch (e) {
    console.error("[email] error enviando", e);
    return false;
  }
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function layout(title: string, body: string): string {
  return `<!doctype html><html><body style="margin:0;background:#f4f6f8;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
  <div style="max-width:520px;margin:24px auto;background:#fff;border-radius:12px;padding:28px">
    <h1 style="margin:0 0 16px;font-size:20px">${title}</h1>
    ${body}
  </div></body></html>`;
}

function row(label: string, value: string): string {
  return `<tr><td style="padding:6px 0;color:#64748b;width:120px">${label}</td><td style="padding:6px 0;font-weight:bold">${value}</td></tr>`;
}

/**
 * Avisos de "reserva confirmada": mail al jugador (si tiene email), mail +
 * notificación push a los dueños/admins del club. Llamar UNA vez, cuando la reserva pasa a CONFIRMED.
 * Nunca tira: los errores se loguean.
 */
export async function sendBookingConfirmedEmails(bookingId: string): Promise<void> {
  try {
    const b = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        user: { select: { email: true, name: true } },
        court: { select: { name: true } },
        payment: { select: { status: true, amountCents: true } },
        club: {
          select: {
            name: true,
            slug: true,
            address: true,
            phone: true,
            whatsappPhone: true,
            timezone: true,
            memberships: {
              where: { role: { in: ["OWNER", "ADMIN"] } },
              select: { user: { select: { id: true, email: true } } },
            },
          },
        },
      },
    });
    if (!b) return;

    const tz = b.club.timezone;
    const fecha = new Intl.DateTimeFormat("es-AR", {
      weekday: "long",
      day: "numeric",
      month: "long",
      timeZone: tz,
    }).format(b.startTime);
    const hora = (d: Date) =>
      new Intl.DateTimeFormat("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: tz }).format(d);
    const horario = `${hora(b.startTime)} a ${hora(b.endTime)}`;
    const senia = b.payment?.status === "APPROVED" ? b.payment.amountCents : 0;
    const resto = Math.max(0, b.priceCents - senia);
    const base = process.env.AUTH_URL ?? "";
    const cliente = b.customerName ?? b.user?.name ?? "Jugador";

    const detalle = `<table style="width:100%;border-collapse:collapse;font-size:14px">
      ${row("Club", esc(b.club.name))}
      ${row("Cancha", esc(b.court.name))}
      ${row("Día", esc(fecha))}
      ${row("Horario", horario)}
      ${b.priceCents > 0 ? row("Precio", formatCents(b.priceCents)) : ""}
      ${senia > 0 ? row("Seña pagada", `${formatCents(senia)} ✓`) : ""}
      ${senia > 0 && resto > 0 ? row("Resta pagar", `${formatCents(resto)} en el club`) : ""}
    </table>`;

    const jobs: Promise<boolean>[] = [];

    if (b.user?.email) {
      const contacto = [b.club.address, b.club.whatsappPhone ?? b.club.phone]
        .filter(Boolean)
        .map((x) => esc(String(x)))
        .join(" · ");
      jobs.push(
        sendEmail({
          to: b.user.email,
          subject: `Turno confirmado · ${b.club.name} · ${fecha} ${hora(b.startTime)}`,
          html: layout(
            "¡Tu turno está confirmado! 🎾",
            `<p style="margin:0 0 16px;font-size:14px">Hola ${esc(cliente)}, te esperamos.</p>
             ${detalle}
             ${contacto ? `<p style="margin:16px 0 0;font-size:13px;color:#64748b">${contacto}</p>` : ""}
             ${base ? `<p style="margin:20px 0 0"><a href="${base}/mis-turnos" style="background:#0ea5e9;color:#fff;text-decoration:none;padding:10px 16px;border-radius:8px;font-size:14px">Ver mis turnos</a></p>` : ""}`,
          ),
        }),
      );
    }

    const admins = [...new Set(b.club.memberships.map((m) => m.user.email).filter((e): e is string => !!e))];
    if (admins.length > 0) {
      jobs.push(
        sendEmail({
          to: admins,
          subject: `Nueva reserva · ${b.court.name} · ${fecha} ${hora(b.startTime)}${senia > 0 ? " · seña pagada" : ""}`,
          replyTo: b.user?.email ?? undefined,
          html: layout(
            "Nueva reserva confirmada",
            `<p style="margin:0 0 16px;font-size:14px"><strong>${esc(cliente)}</strong>${b.user?.email ? ` (${esc(b.user.email)})` : ""} reservó:</p>
             ${detalle}
             ${base ? `<p style="margin:20px 0 0"><a href="${base}/club/${b.club.slug}/panel/reservas" style="color:#0ea5e9;font-size:14px">Abrir la agenda</a></p>` : ""}`,
          ),
        }),
      );
    }

    // Push a los dispositivos de dueños/admins (app instalada o navegador).
    const adminIds = b.club.memberships.map((m) => m.user.id);
    const push = sendPushToUsers(adminIds, {
      title: `Nueva reserva · ${b.court.name}`,
      body: `${cliente} · ${fecha} ${horario}${senia > 0 ? ` · seña ${formatCents(senia)} ✓` : ""}`,
      url: `/club/${b.club.slug}/panel/reservas`,
      tag: `booking-${b.id}`,
    });

    await Promise.all([...jobs, push]);
  } catch (e) {
    console.error("[email] confirmación de reserva", bookingId, e);
  }
}
