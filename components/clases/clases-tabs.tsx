"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS: { seg: string; label: string; short?: string; icon: string }[] = [
  { seg: "/agenda", label: "Agenda", icon: "📅" },
  { seg: "", label: "Grupos", icon: "👥" },
  { seg: "/particulares", label: "Particulares", short: "Particular", icon: "🎾" },
  { seg: "/packs", label: "Packs y pagos", short: "Pagos", icon: "💵" },
  { seg: "/planes", label: "Precios", icon: "🏷️" },
];

/** Pestañas de Clases: 5 botones que entran en el celular sin desplazar. */
export function ClasesTabs({ slug }: { slug: string }) {
  const path = usePathname();
  const base = `/club/${slug}/panel/clases`;
  const activo = (seg: string) =>
    seg === ""
      ? !TABS.some((t) => t.seg && path.startsWith(base + t.seg)) && !path.startsWith(base + "/clase/")
      : path.startsWith(base + seg) || (seg === "/agenda" && path.startsWith(base + "/clase/"));
  return (
    <nav className="mb-5 grid grid-cols-5 gap-1 rounded-2xl border border-white/8 bg-surface/40 p-1 sm:inline-grid sm:gap-1">
      {TABS.map((t) => (
        <Link
          key={t.seg}
          href={base + t.seg}
          aria-current={activo(t.seg) ? "page" : undefined}
          className={[
            "flex flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 py-2 text-center text-[11px] font-medium leading-tight sm:flex-row sm:gap-1.5 sm:px-4 sm:text-sm",
            activo(t.seg) ? "bg-brand-500/20 text-brand-100" : "text-slate-300 hover:bg-white/5",
          ].join(" ")}
        >
          <span aria-hidden className="text-base sm:text-sm">
            {t.icon}
          </span>
          <span className="sm:hidden">{t.short ?? t.label}</span>
          <span className="hidden sm:inline">{t.label}</span>
        </Link>
      ))}
    </nav>
  );
}
