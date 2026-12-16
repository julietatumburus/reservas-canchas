import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/email";
import type { Prisma } from "@/lib/generated/prisma/client";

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

  const asunto =
    purpose === "VERIFY"
      ? `Tu código para crear la cuenta: ${code}`
      : `Tu código para cambiar la contraseña: ${code}`;
  const texto =
    purpose === "VERIFY"
      ? "Usá este código para confirmar tu email y crear tu cuenta."
      : "Usá este código para elegir una contraseña nueva. Si no lo pediste, ignorá este mail.";
  const enviado = await sendEmail({
    to: email,
    subject: asunto,
    html: `<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;background:#f4f6f8;margin:0">
      <div style="max-width:480px;margin:24px auto;background:#fff;border-radius:12px;padding:28px;color:#0f172a">
        <p style="margin:0 0 12px;font-size:15px">${texto}</p>
        <p style="font-size:34px;letter-spacing:8px;font-weight:bold;margin:18px 0">${code}</p>
        <p style="margin:0;font-size:13px;color:#64748b">Vence en 15 minutos.</p>
      </div></body></html>`,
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
  if (row.attempts >= MAX_ATTEMPTS) {
    return { ok: false, error: "Demasiados intentos. Pedí un código nuevo." };
  }
  const given = sha(`${email}:${purpose}:${code.trim()}`);
  const ok = crypto.timingSafeEqual(Buffer.from(given), Buffer.from(row.codeHash));
  if (!ok) {
    await prisma.emailCode.update({
      where: { id: row.id },
      data: { attempts: { increment: 1 } },
    });
    return { ok: false, error: "Código incorrecto." };
  }
  await prisma.emailCode.delete({ where: { id: row.id } });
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
