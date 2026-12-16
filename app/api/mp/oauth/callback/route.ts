import { NextResponse, type NextRequest } from "next/server";
import { requireClubAccess } from "@/lib/club";
import { connectClubMp } from "@/lib/mercadopago";

// Detrás del proxy (Coolify) request.url es la dirección interna del
// contenedor (0.0.0.0:3000): las redirecciones usan la URL pública.
function publicBase(request: Request): string {
  return process.env.AUTH_URL || request.url;
}

// MercadoPago vuelve acá con ?code=...&state=... después de que el dueño del
// club autoriza. Canjeamos el code por los tokens y los guardamos encriptados.
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state") ?? "";
  const expected = request.cookies.get("mp_oauth_state")?.value;

  const slug = state.split(".")[1] ?? "";
  if (!slug || !expected || expected !== state) {
    return NextResponse.redirect(new URL("/", publicBase(request)));
  }

  const { club } = await requireClubAccess(slug, ["OWNER", "ADMIN"]);
  const ajustes = new URL(`/club/${slug}/panel/ajustes`, publicBase(request));

  if (!code) {
    ajustes.searchParams.set("mp", "cancelado");
  } else {
    try {
      await connectClubMp(club.id, code);
      ajustes.searchParams.set("mp", "ok");
    } catch (e) {
      console.error("MP OAuth callback", e);
      ajustes.searchParams.set("mp", "error");
    }
  }

  const res = NextResponse.redirect(ajustes);
  res.cookies.delete({ name: "mp_oauth_state", path: "/api/mp/oauth" });
  return res;
}
