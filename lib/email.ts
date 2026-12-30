import { prisma } from "@/lib/prisma";
import { formatCents } from "@/lib/slots";
import { sendPushToUsers } from "@/lib/push";
import { emailLayout, details, p, esc, appUrl } from "@/lib/email-template";

// Envío de mails transaccionales con Resend (https://resend.com), por su API
// HTTP (sin dependencias). Si falta RESEND_API_KEY, no se envía nada y la app
// sigue funcionando igual (solo se loguea).
//
//   RESEND_API_KEY="re_..."
//   EMAIL_FROM="Reservas <reservas@tudominio.com>"   (dominio verificado en Resend)

type Mail = { to: string | string[]; subject: string; html: string; replyTo?: string };

export type SendResult = { ok: boolean; status?: number; error?: string; id?: string };

/** Igual que sendEmail pero devuelve el detalle (para diagnóstico). */
export async function sendEmailDetailed(mail: Mail): Promise<SendResult> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!key || !from) {
    console.info("[email] sin RESEND_API_KEY/EMAIL_FROM, no se envía:", mail.subject);
    return { ok: false, error: `Falta ${!key ? "RESEND_API_KEY" : "EMAIL_FROM"} en el servidor.` };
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
    const text = await res.text();
    if (!res.ok) {
      console.error("[email] Resend", res.status, text);
      let msg = text;
      try {
        msg = (JSON.parse(text) as { message?: string }).message ?? text;
      } catch {}
      return { ok: false, status: res.status, error: msg.slice(0, 300) };
    }
    let id: string | undefined;
    try {
      id = (JSON.parse(text) as { id?: string }).id;
    } catch {}
    return { ok: true, status: res.status, id };
  } catch (e) {
    console.error("[email] error enviando", e);
    return { ok: false, error: e instanceof Error ? e.message : "Error de red" };
  }
}

export async function sendEmail(mail: Mail): Promise<boolean> {
  return (await sendEmailDetailed(mail)).ok;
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
              // Los superadmins de la plataforma no reciben avisos de los clubes.
              where: { role: { in: ["OWNER", "ADMIN"] }, user: { role: { not: "SUPERADMIN" } } },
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
    const base = appUrl();
    const cliente = b.customerName ?? b.user?.name ?? "Jugador";

    const detalle = details([
      ["Club", esc(b.club.name)],
      ["Cancha", esc(b.court.name)],
      ["Día", esc(fecha.charAt(0).toUpperCase() + fecha.slice(1))],
      ["Horario", horario],
      [b.kind === "CLASS" ? "Clase" : "Tipo", b.kind === "CLASS" ? esc(b.instructor ? `con ${b.instructor}` : "Clase") : "Alquiler de cancha"],
      ["Precio", b.priceCents > 0 && formatCents(b.priceCents)],
      ["Seña pagada", senia > 0 && `<span style="color:#3f6212">${formatCents(senia)} ✓</span>`],
      ["Resta pagar", senia > 0 && resto > 0 && `${formatCents(resto)} en el club`],
    ]);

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
          html: emailLayout({
            preheader: `${b.club.name} · ${fecha} de ${horario} · ${b.court.name}`,
            eyebrow: "Reserva confirmada",
            title: "¡Tu turno está confirmado! 🎾",
            body: p(`Hola ${esc(cliente)}, ya tenés tu lugar. Te esperamos en la cancha.`) + detalle,
            cta: base ? { label: "Ver mis turnos", url: `${base}/mis-turnos` } : undefined,
            footnote: `${contacto ? `${contacto}<br>` : ""}¿No podés ir? Cancelá desde “Mis turnos” para liberar la cancha.`,
          }),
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
          html: emailLayout({
            preheader: `${cliente} · ${fecha} ${horario}${senia > 0 ? ` · seña ${formatCents(senia)}` : ""}`,
            eyebrow: b.club.name,
            title: "Nueva reserva confirmada",
            body:
              p(`<strong>${esc(cliente)}</strong>${b.user?.email ? ` (${esc(b.user.email)})` : ""} reservó:`) + detalle,
            cta: base ? { label: "Abrir la agenda", url: `${base}/club/${b.club.slug}/panel/reservas` } : undefined,
            footnote: "Respondé este mail para escribirle directo al jugador.",
          }),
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

/** Aviso de seguridad a un usuario (contraseña creada/cambiada, etc.). Nunca tira. */
export async function sendSecurityNotice(
  to: string,
  kind: "password-set" | "password-changed" | "register-attempt",
): Promise<void> {
  const base = appUrl();
  const t = {
    "password-set": {
      subject: "Agregaste una contraseña a tu cuenta de MiCancha",
      title: "Tu cuenta ahora tiene contraseña",
      body: "Confirmaste tu email y le agregaste una contraseña a tu cuenta. Desde ahora podés entrar con Google o con email y contraseña.",
    },
    "password-changed": {
      subject: "Tu contraseña de MiCancha cambió",
      title: "Cambiaste tu contraseña",
      body: "La contraseña de tu cuenta se cambió recién. Por seguridad cerramos las sesiones abiertas en otros dispositivos.",
    },
    "register-attempt": {
      subject: "Intentaron crear una cuenta con tu email",
      title: "Ya tenés una cuenta",
      body: "Alguien (¿vos?) intentó registrarse en MiCancha con este email, pero ya tenés una cuenta. Podés entrar normalmente o recuperar tu contraseña.",
    },
  }[kind];
  try {
    await sendEmail({
      to,
      subject: t.subject,
      html: emailLayout({
        preheader: t.title,
        eyebrow: "Seguridad de tu cuenta",
        title: t.title,
        body: p(esc(t.body)),
        cta: base
          ? kind === "register-attempt"
            ? { label: "Ingresar", url: `${base}/ingresar` }
            : { label: "Ir a MiCancha", url: `${base}/mis-turnos` }
          : undefined,
        footnote:
          kind === "register-attempt"
            ? "Si no fuiste vos, no tenés que hacer nada: tu cuenta sigue igual."
            : `¿No fuiste vos? Cambiá la contraseña ya mismo desde ${base ? `<a href="${base}/recuperar" style="color:#1f7ad4">${esc(base.replace(/^https?:\/\//, ""))}/recuperar</a>` : "“Olvidé mi contraseña”"} y escribinos.`,
      }),
    });
  } catch (e) {
    console.error("[email] aviso de seguridad", kind, e);
  }
}

const ROLE_ES: Record<string, string> = { OWNER: "dueño", ADMIN: "administrador", STAFF: "empleado" };

/** Invitación a administrar un club. Devuelve si se pudo enviar. */
export async function sendClubInviteEmail(opts: {
  to: string;
  clubName: string;
  role: string;
  url: string;
  tieneCuenta: boolean;
}): Promise<boolean> {
  const rol = ROLE_ES[opts.role] ?? "miembro";
  try {
    return await sendEmail({
      to: opts.to,
      subject: `Te sumaron a ${opts.clubName} en MiCancha`,
      html: emailLayout({
        preheader: `Ya podés gestionar ${opts.clubName}: turnos, cobros y más.`,
        eyebrow: "Invitación",
        title: `¡Bienvenido a ${opts.clubName}!`,
        body:
          p(`Te dieron acceso como <strong>${esc(rol)}</strong> del club <strong>${esc(opts.clubName)}</strong> en MiCancha.`) +
          p(
            opts.tieneCuenta
              ? "Ingresá con tu cuenta de siempre y vas a ver el panel del club."
              : "Para empezar, creá tu cuenta con <strong>este mismo email</strong> (o entrá con Google usando este email). Vas a llegar directo al panel del club.",
          ) +
          p("Desde el panel cargás canchas, horarios y tarifas, ves la agenda y conectás MercadoPago para cobrar señas."),
        cta: { label: opts.tieneCuenta ? "Ir al panel" : "Crear mi cuenta", url: opts.url },
        footnote: "Si no esperabas este mail, podés ignorarlo.",
      }),
    });
  } catch (e) {
    console.error("[email] invitación de club", e);
    return false;
  }
}

/** Invitación a un alumno para ver su pack y sus clases en la app. */
export async function sendAlumnoInviteEmail(opts: {
  to: string;
  name: string;
  clubName: string;
  url: string;
}): Promise<boolean> {
  try {
    return await sendEmail({
      to: opts.to,
      subject: `${opts.clubName} te invitó a ver tus clases en MiCancha`,
      html: emailLayout({
        preheader: "Mirá tu pack del mes y las clases que tomaste.",
        eyebrow: "Invitación",
        title: `¡Hola ${opts.name.split(" ")[0]}!`,
        body:
          p(`<strong>${esc(opts.clubName)}</strong> te invitó a MiCancha para que veas tus clases.`) +
          p("Vas a poder ver el pack que tenés este mes, cuántas clases te quedan, los pagos y tu asistencia."),
        cta: { label: "Aceptar invitación", url: opts.url },
        footnote: "Entrá con Google o creá tu cuenta en un minuto. Si no esperabas este mail, podés ignorarlo.",
      }),
    });
  } catch (e) {
    console.error("[email] invitación de alumno", e);
    return false;
  }
}
