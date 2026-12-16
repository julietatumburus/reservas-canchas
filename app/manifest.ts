import type { MetadataRoute } from "next";

// Manifiesto PWA: permite "Agregar a pantalla de inicio" / instalar la app.
// En iPhone, las notificaciones push solo funcionan con la app instalada.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "MiCancha — Reservas",
    short_name: "MiCancha",
    description: "Reservas de canchas y panel del club",
    start_url: "/post-login",
    scope: "/",
    display: "standalone",
    background_color: "#1a1d24",
    theme_color: "#1a1d24",
    icons: [
      { src: "/pwa-icon/192", sizes: "192x192", type: "image/png" },
      { src: "/pwa-icon/512", sizes: "512x512", type: "image/png" },
      { src: "/pwa-icon/512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
