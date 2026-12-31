"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS: { seg: string; label: string; icon: string }[] = [
  { seg: "", label: "Calendario", icon: "📅" },
  { seg: "/packs", label: "Pagos", icon: "💵" },
  { seg: "/planes", label: "Precios", icon: "🏷️" },
];

/** Pestañas de Clases: 3 botones grandes. */
export function ClasesTabs({ slug }: { slug: string }) {
  const path = usePathname();
  const base = `/club/${slug}/panel/clases`;
  const activo = (seg: string) =>
    seg === "" ? !TABS.some((t) => t.seg && path.startsWith(base + t.seg)) : path.startsWith(base + seg);
  return (
    <nav className="mb-5 grid grid-cols-3 gap-1 rounded-2xl border border-white/8 bg-surface/40 p-1 sm:inline-grid">
      {TABS.map((t) => (
        <Link
          key={t.seg}
          href={base + t.seg}
          aria-current={activo(t.seg) ? "page" : undefined}
          className={[
            "flex items-center justify-center gap-1.5 rounded-xl px-2 py-3 text-sm font-semibold sm:px-6",
            activo(t.seg) ? "bg-brand-500/20 text-brand-100" : "text-slate-300 hover:bg-white/5",
          ].join(" ")}
        >
          <span aria-hidden>{t.icon}</span>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
