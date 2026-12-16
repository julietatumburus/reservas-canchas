"use server";

import { redirect } from "next/navigation";
import { AuthError } from "next-auth";
import { prisma } from "@/lib/prisma";
import { signIn } from "@/lib/auth";
import { hashPassword, passwordError } from "@/lib/password";
import { sendCode, consumeCode, createLoginToken, isValidEmail, normEmail } from "@/lib/otp";

export type FormState = { error?: string; info?: string };

/** Solo destinos internos (evita open redirect). */
function safeDest(raw: FormDataEntryValue | null): string {
  const d = String(raw ?? "");
  return d.startsWith("/") && !d.startsWith("//") ? d : "/post-login";
}

async function entrarConToken(email: string, dest: string) {
  const loginToken = await createLoginToken(email);
  // signIn redirige (lanza NEXT_REDIRECT) si sale bien.
  await signIn("password", { email, loginToken, redirectTo: dest });
}

// ---- Login con email + contraseña -----------------------------------------

export async function ingresarConPassword(_prev: FormState, fd: FormData): Promise<FormState> {
  const email = normEmail(String(fd.get("email") ?? ""));
  const password = String(fd.get("password") ?? "");
  const dest = safeDest(fd.get("dest"));
  if (!email || !password) return { error: "Completá email y contraseña." };

  try {
    await signIn("password", { email, password, redirectTo: dest });
  } catch (err) {
    if (err instanceof AuthError) {
      const u = await prisma.user.findUnique({ where: { email }, select: { passwordHash: true } });
      if (u && !u.passwordHash) {
        return {
          error:
            "Esta cuenta entra con Google. Usá “Continuar con Google” o creá una contraseña con “Olvidé mi contraseña”.",
        };
      }
      return { error: "Email o contraseña incorrectos." };
    }
    throw err;
  }
  return {};
}

// ---- Registro -------------------------------------------------------------

export async function registrarse(_prev: FormState, fd: FormData): Promise<FormState> {
  const name = String(fd.get("name") ?? "").trim();
  const email = normEmail(String(fd.get("email") ?? ""));
  const phone = String(fd.get("phone") ?? "").trim();
  const password = String(fd.get("password") ?? "");
  const dest = safeDest(fd.get("dest"));

  if (name.length < 2) return { error: "Poné tu nombre y apellido." };
  if (!isValidEmail(email)) return { error: "El email no es válido." };
  if (phone && !/^[+\d\s()-]{6,25}$/.test(phone)) return { error: "El teléfono no es válido." };
  const pe = passwordError(password);
  if (pe) return { error: pe };

  const existente = await prisma.user.findUnique({
    where: { email },
    select: { passwordHash: true },
  });
  if (existente?.passwordHash) {
    return { error: "Ya existe una cuenta con ese email. Ingresá o recuperá tu contraseña." };
  }

  // Los datos quedan pendientes en el código: la cuenta se crea/actualiza
  // recién cuando se valida el email.
  const res = await sendCode(email, "VERIFY", {
    name,
    phone: phone || null,
    passwordHash: await hashPassword(password),
  });
  if (res.error) return { error: res.error };

  redirect(`/verificar?email=${encodeURIComponent(email)}&dest=${encodeURIComponent(dest)}`);
}

export async function verificarEmail(_prev: FormState, fd: FormData): Promise<FormState> {
  const email = normEmail(String(fd.get("email") ?? ""));
  const code = String(fd.get("code") ?? "").replace(/\D/g, "");
  const dest = safeDest(fd.get("dest"));
  if (code.length !== 6) return { error: "El código tiene 6 dígitos." };

  const res = await consumeCode(email, "VERIFY", code);
  if (!res.ok) return { error: res.error };

  const p = (res.payload ?? {}) as { name?: string; phone?: string | null; passwordHash?: string };
  if (!p.passwordHash) return { error: "Registro inválido. Empezá de nuevo." };

  await prisma.user.upsert({
    where: { email },
    // Si ya existía (p. ej. entró con Google), se le agrega la contraseña.
    update: {
      passwordHash: p.passwordHash,
      emailVerified: new Date(),
      ...(p.phone ? { phone: p.phone } : {}),
    },
    create: {
      email,
      name: p.name ?? email.split("@")[0],
      phone: p.phone ?? null,
      passwordHash: p.passwordHash,
      emailVerified: new Date(),
    },
  });

  await entrarConToken(email, dest);
  return {};
}

export async function reenviarCodigoRegistro(_prev: FormState, fd: FormData): Promise<FormState> {
  // El registro guarda los datos en el código: para reenviar hay que volver a
  // completar el formulario (así no guardamos la contraseña en otro lado).
  const email = normEmail(String(fd.get("email") ?? ""));
  const row = await prisma.emailCode.findFirst({
    where: { email, purpose: "VERIFY" },
    orderBy: { createdAt: "desc" },
  });
  if (!row?.payload) return { error: "Volvé a completar el registro para recibir otro código." };
  const res = await sendCode(email, "VERIFY", row.payload as object);
  return res.error ? { error: res.error } : { info: "Te mandamos un código nuevo." };
}

// ---- Recuperar contraseña -------------------------------------------------

export async function pedirCodigoReset(_prev: FormState, fd: FormData): Promise<FormState> {
  const email = normEmail(String(fd.get("email") ?? ""));
  const dest = safeDest(fd.get("dest"));
  if (!isValidEmail(email)) return { error: "El email no es válido." };

  const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  // No revelar si el email existe: mismo resultado en ambos casos.
  if (user) {
    const res = await sendCode(email, "RESET");
    if (res.error) return { error: res.error };
  }
  redirect(`/recuperar?paso=codigo&email=${encodeURIComponent(email)}&dest=${encodeURIComponent(dest)}`);
}

export async function cambiarPassword(_prev: FormState, fd: FormData): Promise<FormState> {
  const email = normEmail(String(fd.get("email") ?? ""));
  const code = String(fd.get("code") ?? "").replace(/\D/g, "");
  const password = String(fd.get("password") ?? "");
  const dest = safeDest(fd.get("dest"));
  if (code.length !== 6) return { error: "El código tiene 6 dígitos." };
  const pe = passwordError(password);
  if (pe) return { error: pe };

  const res = await consumeCode(email, "RESET", code);
  if (!res.ok) return { error: res.error };

  await prisma.user.update({
    where: { email },
    data: { passwordHash: await hashPassword(password), emailVerified: new Date() },
  });
  await entrarConToken(email, dest);
  return {};
}
