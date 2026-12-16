import { ImageResponse } from "next/og";

// Ícono de la app (PNG) generado al vuelo: /pwa-icon/192, /pwa-icon/512, /pwa-icon/180.
const SIZES = [180, 192, 512] as const;

export function generateStaticParams() {
  return SIZES.map((s) => ({ size: String(s) }));
}

export async function GET(_req: Request, ctx: { params: Promise<{ size: string }> }) {
  const { size: raw } = await ctx.params;
  const size = SIZES.includes(Number(raw) as (typeof SIZES)[number]) ? Number(raw) : 192;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "linear-gradient(135deg, #2f9be6 0%, #c2e636 100%)",
        }}
      >
        <div
          style={{
            width: "62%",
            height: "62%",
            borderRadius: "50%",
            background: "#1a1d24",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "#c2e636",
            fontSize: size * 0.36,
            fontWeight: 800,
            fontFamily: "sans-serif",
          }}
        >
          S
        </div>
      </div>
    ),
    { width: size, height: size },
  );
}
