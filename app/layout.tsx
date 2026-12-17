import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { ImpersonationBanner } from "@/components/impersonation-banner";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "MiCancha — Reservá padel y tenis online",
  description:
    "Plataforma para clubes de padel y tenis: gestioná tus canchas y turnos, y dejá que tus jugadores reserven y paguen online con MercadoPago.",
  // App instalable (PWA): ícono y modo app en iPhone.
  appleWebApp: { capable: true, title: "MiCancha", statusBarStyle: "black-translucent" },
  icons: { apple: "/pwa-icon/180" },
};

export const viewport: Viewport = { themeColor: "#1a1d24", viewportFit: "cover" };

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="es"
      data-scroll-behavior="smooth"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-bg pt-[env(safe-area-inset-top)] text-slate-200">
        {children}
        <ImpersonationBanner />
      </body>
    </html>
  );
}
