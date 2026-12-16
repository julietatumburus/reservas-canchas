import { prisma } from "@/lib/prisma";
import { encryptSecret, decryptSecret } from "@/lib/crypto";

// Conexión de la cuenta de MercadoPago de cada club (OAuth de MP). Con esto la
// seña cae directo en la cuenta del club y, opcionalmente, la plataforma se
// queda con una comisión (marketplace_fee).
//
// Requiere una aplicación de MP (tipo Marketplace / "Pagos online") con:
//   MP_CLIENT_ID, MP_CLIENT_SECRET
//   Redirect URI registrada: <AUTH_URL>/api/mp/oauth/callback

const AUTH_HOST = "https://auth.mercadopago.com.ar";
const API = "https://api.mercadopago.com";

export function mpOAuthConfigured(): boolean {
  return !!process.env.MP_CLIENT_ID && !!process.env.MP_CLIENT_SECRET;
}

export function mpRedirectUri(): string {
  return `${process.env.AUTH_URL ?? ""}/api/mp/oauth/callback`;
}

export function mpAuthorizeUrl(state: string): string {
  const q = new URLSearchParams({
    client_id: process.env.MP_CLIENT_ID ?? "",
    response_type: "code",
    platform_id: "mp",
    state,
    redirect_uri: mpRedirectUri(),
  });
  return `${AUTH_HOST}/authorization?${q.toString()}`;
}

type TokenResponse = {
  access_token: string;
  refresh_token?: string;
  expires_in?: number; // segundos (MP: ~180 días)
  user_id?: number | string;
};

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch(`${API}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      client_id: process.env.MP_CLIENT_ID,
      client_secret: process.env.MP_CLIENT_SECRET,
      ...body,
    }),
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`MercadoPago OAuth ${res.status}: ${await res.text()}`);
  }
  return (await res.json()) as TokenResponse;
}

async function saveTokens(clubId: string, t: TokenResponse) {
  await prisma.club.update({
    where: { id: clubId },
    data: {
      mpAccessToken: encryptSecret(t.access_token),
      mpRefreshToken: t.refresh_token ? encryptSecret(t.refresh_token) : null,
      mpTokenExpiresAt: t.expires_in ? new Date(Date.now() + t.expires_in * 1000) : null,
      ...(t.user_id !== undefined ? { mpUserId: String(t.user_id) } : {}),
    },
  });
}

/** Canjea el `code` del callback de OAuth y guarda los tokens del club. */
export async function connectClubMp(clubId: string, code: string) {
  const t = await tokenRequest({
    grant_type: "authorization_code",
    code,
    redirect_uri: mpRedirectUri(),
  });
  await saveTokens(clubId, t);
}

export async function disconnectClubMp(clubId: string) {
  await prisma.club.update({
    where: { id: clubId },
    data: { mpAccessToken: null, mpRefreshToken: null, mpTokenExpiresAt: null, mpUserId: null },
  });
}

/**
 * Modo prueba: token de una cuenta de prueba de MP (MP_TEST_ACCESS_TOKEN) que
 * usan los clubes que todavía no conectaron su cuenta. Sirve para probar el
 * checkout sin el OAuth. En producción solo se activa con MP_TEST_MODE="true".
 */
export function mpTestToken(): string | null {
  const t = process.env.MP_TEST_ACCESS_TOKEN?.trim();
  if (!t) return null;
  const allowed = process.env.NODE_ENV !== "production" || process.env.MP_TEST_MODE === "true";
  return allowed ? t : null;
}

const REFRESH_MARGIN_MS = 7 * 24 * 60 * 60 * 1000; // renovar si vence en < 7 días

/**
 * Access token vigente del club (desencriptado), renovándolo si está por
 * vencer. null si el club no conectó MP o la renovación falló.
 */
export async function getClubMpToken(clubId: string): Promise<string | null> {
  const club = await prisma.club.findUnique({
    where: { id: clubId },
    select: { mpAccessToken: true, mpRefreshToken: true, mpTokenExpiresAt: true },
  });
  if (!club?.mpAccessToken) return mpTestToken();

  const access = decryptSecret(club.mpAccessToken);
  const expiring =
    club.mpTokenExpiresAt && club.mpTokenExpiresAt.getTime() - Date.now() < REFRESH_MARGIN_MS;

  if (expiring && club.mpRefreshToken && mpOAuthConfigured()) {
    const refresh = decryptSecret(club.mpRefreshToken);
    if (refresh) {
      try {
        const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: refresh });
        await saveTokens(clubId, t);
        return t.access_token;
      } catch (e) {
        console.error("No se pudo renovar el token de MP del club", clubId, e);
      }
    }
  }
  if (club.mpTokenExpiresAt && club.mpTokenExpiresAt.getTime() <= Date.now()) return null;
  return access;
}

/** Comisión de la plataforma sobre cada seña (MP_MARKETPLACE_FEE_PERCENT, 0–50). */
export function marketplaceFeeCents(amountCents: number): number {
  const pct = Number(process.env.MP_MARKETPLACE_FEE_PERCENT ?? 0);
  if (!Number.isFinite(pct) || pct <= 0) return 0;
  return Math.round((amountCents * Math.min(pct, 50)) / 100);
}
