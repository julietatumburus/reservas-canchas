import { z } from "zod";

// Validación de variables de entorno del servidor.
// Las secretas son opcionales en esta fase (fundación + landing) para que la app
// arranque sin configurarlas; se vuelven necesarias en iteraciones posteriores
// (auth, pagos). DATABASE_URL solo es requerida al usar la DB (ver lib/prisma.ts).
const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),

  // PostgreSQL (Coolify/Hetzner). Requerida para Prisma migrate y queries.
  DATABASE_URL: z.string().min(1).optional(),

  // Dominio raíz para el multitenancy por subdominio.
  // Dev: "lvh.me:3000" (wildcard -> 127.0.0.1). Prod: "tuapp.com".
  // Tolera vacío ("") además de ausente: algunos entornos de build inyectan la
  // var vacía y .default() solo cubre undefined, no "".
  NEXT_PUBLIC_ROOT_DOMAIN: z
    .string()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : "lvh.me:3000")),

  // Auth.js
  AUTH_SECRET: z.string().optional(),
  AUTH_GOOGLE_ID: z.string().optional(),
  AUTH_GOOGLE_SECRET: z.string().optional(),

  // Lista de emails (coma-separada) que son SUPERADMIN de la plataforma.
  SUPERADMIN_EMAILS: z.string().optional(),
  // Habilita el login de prueba (dev). Poné "false" para desactivarlo.
  ALLOW_DEV_LOGIN: z.string().optional(),

  // MercadoPago: app de la plataforma (OAuth). Cada club conecta su cuenta.
  MP_CLIENT_ID: z.string().optional(),
  MP_CLIENT_SECRET: z.string().optional(),
  MP_WEBHOOK_SECRET: z.string().optional(),
  // Comisión de la plataforma sobre cada seña (%), 0 = sin comisión.
  MP_MARKETPLACE_FEE_PERCENT: z.string().optional(),
  // Modo prueba: token de una cuenta vendedora de prueba (ver .env.example).
  MP_TEST_ACCESS_TOKEN: z.string().optional(),
  MP_TEST_MODE: z.string().optional(),
  // Mails (Resend). Sin RESEND_API_KEY no se envían.
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  // Web Push (VAPID): npx web-push generate-vapid-keys
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: z.string().optional(),
  CONTACT_WHATSAPP: z.string().optional(),
  CONTACT_EMAIL: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().optional(),
  // Clave para encriptar tokens en la DB (si falta, se usa AUTH_SECRET).
  TOKEN_ENCRYPTION_KEY: z.string().optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("Variables de entorno inválidas:", parsed.error.flatten().fieldErrors);
  throw new Error("Configuración de entorno inválida. Revisá tu .env (ver .env.example).");
}

export const env = parsed.data;

// Dominio raíz accesible también en cliente (para construir URLs de subdominio).
export const ROOT_DOMAIN =
  process.env.NEXT_PUBLIC_ROOT_DOMAIN && process.env.NEXT_PUBLIC_ROOT_DOMAIN.length > 0
    ? process.env.NEXT_PUBLIC_ROOT_DOMAIN
    : "lvh.me:3000";
