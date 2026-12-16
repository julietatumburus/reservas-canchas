import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/email";
import { emailLayout, codeBox, p, esc } from "@/lib/email-template";
import type { Prisma } from "@/lib/generated/prisma/client";
import { hit, HOUR } from "@/lib/rate-limit";

// Códigos OTP de 6 dígitos por mail (verificar registro / recuperar contraseña)
// y tokens de login de un solo uso. En la DB solo se guarda el hash.

export type CodePurpose = "VERIFY" | "RESET" | "LOGIN";

const CODE_TTL_MS = 15 * 60 * 1000;
const LOGIN_TTL_MS = 2 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;

const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
export const normEmail = (e: string) => e.trim().toLowerCase();

export function isValidEmail(e: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 254;
}

/**
 * Genera y manda por mail un código nuevo (reemplaza los anteriores del mismo
 * propósito). Devuelve error si se pidió otro hace menos de 60 segundos.
 */
export async function sendCode(
  emailRaw: string,
  purpose: "VERIFY" | "RESET",
  payload?: Prisma.InputJsonValue,
): Promise<{ error?: string }> {
  const email = normEmail(emailRaw);
  // Tope de códigos por email (además del minuto entre pedidos).
  if (!hit(`otp-send:${email}`, 6, HOUR)) {
    return { error: "Pediste demasiados códigos. Probá de nuevo en una hora." };
  }
  const last = await prisma.emailCode.findFirst({
    where: { email, purpose },
    orderBy: { createdAt: "desc" },
  });
  if (last && Date.now() - last.createdAt.getTime() < RESEND_COOLDOWN_MS) {
    return { error: "Esperá un minuto antes de pedir otro código." };
  }

  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
  await prisma.$transaction([
    prisma.emailCode.deleteMany({ where: { email, purpose } }),
    prisma.emailCode.create({
      data: {
        email,
        purpose,
        codeHash: sha(`${email}:${purpose}:${code}`),
        payload: payload ?? undefined,
        expires: new Date(Date.now() + CODE_TTL_MS),
      },
    }),
  ]);

  const verify = purpose === "VERIFY";
  const enviado = await sendEmail({
    to: email,
    subject: verify ? `${code} es tu código de MiCancha` : `${code} es tu código para cambiar la contraseña`,
    html: emailLayout({
      preheader: `Tu código es ${code}. Vence en 15 minutos.`,
      eyebrow: verify ? "Confirmá tu email" : "Recuperar contraseña",
      title: verify ? "¡Ya casi estás adentro!" : "Elegí una contraseña nueva",
      body:
        p(
          verify
            ? "Copiá este código en la pantalla de registro para confirmar tu email y crear tu cuenta."
            : "Copiá este código en MiCancha para elegir una contraseña nueva.",
        ) +
        codeBox(code) +
        `<p style="margin:10px 0 0;text-align:center;font-size:13px;color:#64748b">Vence en 15 minutos · no lo compartas con nadie</p>`,
      footnote: esc(
        verify
          ? "Si no te registraste en MiCancha, ignorá este mail: sin el código no se crea ninguna cuenta."
          : "Si no pediste cambiar la contraseña, ignorá este mail: tu contraseña actual sigue funcionando.",
      ),
    }),
  });
  if (!enviado) {
    if (process.env.NODE_ENV !== "production") {
      // Dev sin Resend: mostrar el código en la consola del server.
      console.info(`[otp] ${purpose} ${email}: ${code}`);
    } else {
      return { error: "No pudimos enviar el mail. Probá de nuevo en unos minutos." };
    }
  }
  return {};
}

/**
 * Valida un código. Si es correcto lo consume y devuelve su payload.
 * Cuenta intentos fallidos (máx. 5, después hay que pedir otro).
 */
export async function consumeCode(
  emailRaw: string,
  purpose: CodePurpose,
  code: string,
): Promise<{ ok: true; payload: Prisma.JsonValue | null } | { ok: false; error: string }> {
  const email = normEmail(emailRaw);
  const row = await prisma.emailCode.findFirst({
    where: { email, purpose },
    orderBy: { createdAt: "desc" },
  });
  if (!row || row.expires < new Date()) {
    return { ok: false, error: "El código venció. Pedí uno nuevo." };
  }
  // Reservar el intento de forma atómica ANTES de comparar: así no se puede
  // saltear el máximo mandando muchos intentos en paralelo.
  const reserved = await prisma.emailCode.updateMany({
    where: { id: row.id, attempts: { lt: MAX_ATTEMPTS } },
    data: { attempts: { increment: 1 } },
  });
  if (reserved.count === 0) {
    return { ok: false, error: "Demasiados intentos. Pedí un código nuevo." };
  }
  const given = sha(`${email}:${purpose}:${code.trim()}`);
  const ok = crypto.timingSafeEqual(Buffer.from(given), Buffer.from(row.codeHash));
  if (!ok) return { ok: false, error: "Código incorrecto." };
  // Un solo uso: si dos requests correctos compiten, gana uno.
  const del = await prisma.emailCode.deleteMany({ where: { id: row.id } });
  if (del.count === 0) return { ok: false, error: "El código ya se usó." };
  return { ok: true, payload: row.payload };
}

/** Token de login de un solo uso (para entrar sin reescribir la contraseña). */
export async function createLoginToken(emailRaw: string): Promise<string> {
  const email = normEmail(emailRaw);
  const token = crypto.randomBytes(32).toString("base64url");
  await prisma.$transaction([
    prisma.emailCode.deleteMany({ where: { email, purpose: "LOGIN" } }),
    prisma.emailCode.create({
      data: {
        email,
        purpose: "LOGIN",
        codeHash: sha(`${email}:LOGIN:${token}`),
        expires: new Date(Date.now() + LOGIN_TTL_MS),
      },
    }),
  ]);
  return token;
}
