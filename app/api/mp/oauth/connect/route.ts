import { NextResponse, type NextRequest } from "next/server";
import crypto from "node:crypto";
import { requireClubAccess } from "@/lib/club";
import { mpAuthorizeUrl, mpOAuthConfigured } from "@/lib/mercadopago";

// Detrás del proxy (Coolify) request.url es la dirección interna del
// contenedor (0.0.0.0:3000): las redirecciones usan la URL pública.
function publicBase(request: Request): string {
  return process.env.AUTH_URL || request.url;
}

// Inicia la conexión de la cuenta de MercadoPago del club: redirige al login de
// MP. El `state` (nonce + slug) se guarda en una cookie httpOnly y se verifica
// en el callback para evitar CSRF.
export async function GET(request: NextRequest) {
  const slug = request.nextUrl.searchParams.get("slug") ?? "";
  await requireClubAccess(slug, ["OWNER", "ADMIN"]);

  const ajustes = new URL(`/club/${slug}/panel/ajustes`, publicBase(request));
  if (!mpOAuthConfigured()) {
    ajustes.searchParams.set("mp", "no-config");
    return NextResponse.redirect(ajustes);
  }

  const state = `${crypto.randomBytes(16).toString("hex")}.${slug}`;
  const res = NextResponse.redirect(mpAuthorizeUrl(state));
  res.cookies.set("mp_oauth_state", state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/mp/oauth",
    maxAge: 600,
  });
  return res;
}
