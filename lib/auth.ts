import NextAuth, { type NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { verifyPassword } from "@/lib/password";
import { consumeCode, normEmail } from "@/lib/otp";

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

// El login de prueba (Credentials) se habilita fuera de producción, o en prod
// SOLO si se pide explícitamente con ALLOW_DEV_LOGIN=true (inseguro: cualquiera
// entra como cualquier email; usar únicamente para testear, sacar antes de lanzar).
export const devLoginEnabled =
  process.env.ALLOW_DEV_LOGIN === "true" ||
  (process.env.NODE_ENV !== "production" && process.env.ALLOW_DEV_LOGIN !== "false");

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
    async authorize(creds) {
      const email = normEmail(String(creds?.email ?? ""));
      if (!email) return null;
      const user = await prisma.user.findUnique({ where: { email } });
      if (!user) return null;

      const loginToken = String(creds?.loginToken ?? "");
      if (loginToken) {
        const res = await consumeCode(email, "LOGIN", loginToken);
        if (!res.ok) return null;
      } else {
        const password = String(creds?.password ?? "");
        if (!user.passwordHash || !password) return null;
        if (!(await verifyPassword(password, user.passwordHash))) return null;
      }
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

// Multitenancy por ruta en un solo dominio: cookie host-only (sin dominio fijo).
// Auth.js maneja "secure" automáticamente según el protocolo (HTTPS en prod).
export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma),
  session: { strategy: "jwt" },
  trustHost: true,
  pages: { signIn: "/ingresar" },
  providers,
  callbacks: {
    async redirect({ url, baseUrl }) {
      try {
        const u = new URL(url, baseUrl);
        if (u.origin === baseUrl) return u.toString(); // mismo origen, seguro
      } catch {
        // url inválida -> caer al baseUrl
      }
      return baseUrl;
    },
    async jwt({ token, user }) {
      if (user) {
        token.uid = user.id;
        token.role = (user as { role?: string }).role ?? "USER";
      }
      // Bootstrap de SUPERADMIN por email (configurado en SUPERADMIN_EMAILS).
      const email = token.email?.toLowerCase();
      if (email && superadminEmails.includes(email) && token.role !== "SUPERADMIN") {
        token.role = "SUPERADMIN";
        await prisma.user.updateMany({ where: { email }, data: { role: "SUPERADMIN" } });
      }
      if (!token.role) token.role = "USER";
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = (token.uid as string) ?? "";
        session.user.role = (token.role as string) ?? "USER";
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
  return session.user;
}
