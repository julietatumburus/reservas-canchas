import { ImageResponse } from "next/og";
import { BALL_DATA_URL } from "@/lib/brand-icon";

// Ícono de la app (PNG): /pwa-icon/192, /pwa-icon/512, /pwa-icon/180 (iPhone).
// Fondo oscuro de la marca con la pelota centrada, dentro de la zona segura
// de los íconos "maskable" (Android recorta en círculo o squircle).
const SIZES = [180, 192, 512] as const;

export function generateStaticParams() {
  return SIZES.map((s) => ({ size: String(s) }));
}

export async function GET(_req: Request, ctx: { params: Promise<{ size: string }> }) {
  const { size: raw } = await ctx.params;
  const size = SIZES.includes(Number(raw) as (typeof SIZES)[number]) ? Number(raw) : 192;
  const ball = Math.round(size * 0.6);
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "radial-gradient(circle at 50% 35%, #26303d 0%, #1a1d24 70%)",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
        <img src={BALL_DATA_URL} width={ball} height={ball} />
      </div>
    ),
    { width: size, height: size },
  );
}
