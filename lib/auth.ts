import NextAuth, { type NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { verifyPassword } from "@/lib/password";
import { consumeCode, normEmail } from "@/lib/otp";
import { hit, clearHits, MIN } from "@/lib/rate-limit";

const superadminEmails = (process.env.SUPERADMIN_EMAILS ?? "")
  .split(",")
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);

// Allowlist del login de prueba: emails autorizados a entrar con dev-login.
// En producción, si está vacía, NADIE entra por dev-login (salvo superadmins).
// En dev, vacía = cualquier email (comodidad local).
const devLoginEmails = (process.env.DEV_LOGIN_EMAILS ?? "")
  .split(",")
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);

// El login de prueba (entra sin contraseña) existe SOLO fuera de producción.
// En producción no se puede habilitar de ninguna forma (antes ALLOW_DEV_LOGIN
// lo permitía y era una puerta trasera a SUPERADMIN).
export const devLoginEnabled =
  process.env.NODE_ENV !== "production" && process.env.ALLOW_DEV_LOGIN !== "false";

// Cada cuánto el JWT se re-valida contra la DB (usuario borrado/bloqueado,
// cambio de rol o de contraseña). Corto: el costo es una query liviana.
const RECHECK_MS = 60_000;
// Duración máxima de una suplantación de identidad.
export const IMPERSONATION_MS = 60 * 60_000;

const providers: NextAuthConfig["providers"] = [];

if (process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET) {
  providers.push(
    Google({
      clientId: process.env.AUTH_GOOGLE_ID,
      clientSecret: process.env.AUTH_GOOGLE_SECRET,
      allowDangerousEmailAccountLinking: true,
    }),
  );
}

// Email + contraseña (cuentas creadas con registro + código por mail). También
// acepta un loginToken de un solo uso, para entrar directo después de validar
// el email o de cambiar la contraseña, sin pedirla de nuevo.
providers.push(
  Credentials({
    id: "password",
    name: "Email y contraseña",
    credentials: {
      email: { label: "Email", type: "email" },
      password: { label: "Contraseña", type: "password" },
      loginToken: { type: "text" },
    },
    async authorize(creds, request) {
      const email = normEmail(String(creds?.email ?? ""));
      if (!email) return null;
      // Anti fuerza bruta: por email y por IP.
      const ip =
        request?.headers?.get("x-forwarded-for")?.split(",")[0]?.trim() ??
        request?.headers?.get("x-real-ip") ??
        "local";
      if (!hit(`login:${email}`, 10, 15 * MIN) || !hit(`login-ip:${ip}`, 40, 15 * MIN)) {
        return null;
      }
      const user = await prisma.user.findUnique({ where: { email } });
      if (!user || user.blockedAt) return null;

      const loginToken = String(creds?.loginToken ?? "");
      if (loginToken) {
        const res = await consumeCode(email, "LOGIN", loginToken);
        if (!res.ok) return null;
      } else {
        const password = String(creds?.password ?? "");
        if (!user.passwordHash || !password) return null;
        if (!(await verifyPassword(password, user.passwordHash))) return null;
      }
      clearHits(`login:${email}`);
      return { id: user.id, email: user.email, name: user.name, role: user.role };
    },
  }),
);

if (devLoginEnabled) {
  providers.push(
    Credentials({
      id: "dev",
      name: "Acceso de prueba",
      credentials: { email: { label: "Email", type: "email" } },
      async authorize(creds) {
        const email = String(creds?.email ?? "").trim().toLowerCase();
        if (!email.includes("@")) return null;
        // Capa de seguridad: limitar quién puede usar el login de prueba.
        const isProd = process.env.NODE_ENV === "production";
        const permitido =
          superadminEmails.includes(email) ||
          devLoginEmails.includes(email) ||
          (!isProd && devLoginEmails.length === 0);
        if (!permitido) return null;
        const role = superadminEmails.includes(email) ? "SUPERADMIN" : "USER";
        const user = await prisma.user.upsert({
          where: { email },
          update: {},
          create: { email, name: email.split("@")[0], role },
        });
        return { id: user.id, email: user.email, name: user.name, role: user.role };
      },
    }),
  );
}

type Imp = { uid: string; email: string; name: string | null; sv: number; exp: number };

function restoreImpersonator(token: Record<string, unknown>) {
  const imp = token.imp as Imp;
  token.uid = imp.uid;
  token.email = imp.email;
  token.name = imp.name;
  token.picture = null;
  token.role = "SUPERADMIN";
  token.sv = imp.sv;
  token.chk = 0; // forzar re-validación en el próximo request
  delete token.imp;
}

// Multitenancy por ruta en un solo dominio: cookie host-only (sin dominio fijo).
// Auth.js maneja "secure" automáticamente según el protocolo (HTTPS en prod).
export const { handlers, auth, signIn, signOut, unstable_update } = NextAuth({
  adapter: PrismaAdapter(prisma),
  session: { strategy: "jwt" },
  trustHost: true,
  pages: { signIn: "/ingresar" },
  providers,
  callbacks: {
    async signIn({ user }) {
      if (!user?.email) return true;
      const u = await prisma.user.findUnique({
        where: { email: user.email.toLowerCase() },
        select: { blockedAt: true },
      });
      return !u?.blockedAt;
    },
    async redirect({ url, baseUrl }) {
      try {
        const u = new URL(url, baseUrl);
        if (u.origin === baseUrl) return u.toString(); // mismo origen, seguro
      } catch {
        // url inválida -> caer al baseUrl
      }
      return baseUrl;
    },
    async jwt({ token, user, trigger, session }) {
      if (user) {
        token.uid = user.id;
        token.role = (user as { role?: string }).role ?? "USER";
        const fresh = await prisma.user.findUnique({
          where: { id: user.id! },
          select: { sessionVersion: true },
        });
        token.sv = fresh?.sessionVersion ?? 0;
        token.chk = Date.now();
      }

      // Bootstrap de SUPERADMIN por email (configurado en SUPERADMIN_EMAILS).
      // No aplica mientras se suplanta a otro usuario.
      const email = token.email?.toLowerCase();
      if (!token.imp && email && superadminEmails.includes(email) && token.role !== "SUPERADMIN") {
        token.role = "SUPERADMIN";
        await prisma.user.updateMany({ where: { email }, data: { role: "SUPERADMIN" } });
      }

      // ---- Suplantar identidad (solo SUPERADMIN, vía unstable_update) ----
      if (trigger === "update" && session && typeof session === "object") {
        const req = session as { impersonate?: string; stopImpersonation?: boolean };
        if (req.impersonate && !token.imp && token.role === "SUPERADMIN") {
          const [me, target] = await Promise.all([
            prisma.user.findUnique({ where: { id: token.uid as string } }),
            prisma.user.findUnique({ where: { id: req.impersonate } }),
          ]);
          if (me?.role === "SUPERADMIN" && target && target.role !== "SUPERADMIN" && !target.blockedAt) {
            token.imp = {
              uid: me.id,
              email: me.email,
              name: me.name,
              sv: token.sv ?? 0,
              exp: Date.now() + IMPERSONATION_MS,
            };
            token.uid = target.id;
            token.email = target.email;
            token.name = target.name;
            token.picture = target.image;
            token.role = target.role;
            token.sv = target.sessionVersion;
            token.chk = Date.now();
          }
        } else if (req.stopImpersonation && token.imp) {
          restoreImpersonator(token);
        }
      }
      // La suplantación vence sola.
      if (token.imp && (token.imp as Imp).exp < Date.now()) restoreImpersonator(token);

      // ---- Re-validación periódica contra la DB ----
      if (token.uid && Date.now() - ((token.chk as number) ?? 0) > RECHECK_MS) {
        const imp = token.imp as Imp | undefined;
        const [u, real] = await Promise.all([
          prisma.user.findUnique({
            where: { id: token.uid as string },
            select: { role: true, sessionVersion: true, blockedAt: true },
          }),
          imp
            ? prisma.user.findUnique({
                where: { id: imp.uid },
                select: { role: true, sessionVersion: true },
              })
            : null,
        ]);
        if (imp && (!real || real.role !== "SUPERADMIN" || real.sessionVersion !== imp.sv)) {
          return null; // el superadmin real perdió el rol o cambió su clave
        }
        if (!u) {
          if (imp) restoreImpersonator(token); // el suplantado fue eliminado
          else return null; // usuario eliminado → sesión inválida
        } else {
          if (!imp && (u.blockedAt || u.sessionVersion !== ((token.sv as number) ?? 0))) {
            return null;
          }
          token.role = u.role;
        }
        token.chk = Date.now();
      }

      if (!token.role) token.role = "USER";
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = (token.uid as string) ?? "";
        session.user.role = (token.role as string) ?? "USER";
        const imp = token.imp as Imp | undefined;
        session.impersonator = imp ? { email: imp.email, exp: imp.exp } : null;
      }
      return session;
    },
  },
});

// ----------------------------------------------------------------------------
// Guards de sesión (runtime Node, en server components / actions)
// ----------------------------------------------------------------------------

export async function requireUser() {
  const session = await auth();
  if (!session?.user) redirect("/ingresar");
  return session.user;
}

export async function requireSuperadmin() {
  const session = await auth();
  if (!session?.user) redirect("/ingresar");
  if (session.user.role !== "SUPERADMIN") redirect("/");
  // Doble chequeo contra la DB para acciones de plataforma.
  const u = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { role: true, blockedAt: true },
  });
  if (u?.role !== "SUPERADMIN" || u.blockedAt) redirect("/");
  return session.user;
}
