import { prisma } from "@/lib/prisma";

// Sirve el logo del club. Siempre es un WEBP re-procesado por nosotros; igual
// los headers impiden que el navegador lo interprete como otra cosa o ejecute
// algo (nosniff + CSP sandbox).
export async function GET(_req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  if (!/^[a-z0-9-]{1,40}$/.test(slug)) return new Response("Not found", { status: 404 });

  const logo = await prisma.clubLogo.findFirst({
    where: { club: { slug } },
    select: { data: true, mime: true, updatedAt: true },
  });
  if (!logo || logo.mime !== "image/webp") return new Response("Not found", { status: 404 });

  return new Response(new Uint8Array(logo.data), {
    headers: {
      "Content-Type": "image/webp",
      "Content-Length": String(logo.data.length),
      "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
      "Last-Modified": logo.updatedAt.toUTCString(),
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Content-Disposition": "inline",
      "Cross-Origin-Resource-Policy": "same-site",
    },
  });
}
