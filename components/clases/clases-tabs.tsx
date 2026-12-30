"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { seg: "", label: "Grupos y asistencia" },
  { seg: "/particulares", label: "Particulares" },
  { seg: "/packs", label: "Packs y pagos" },
  { seg: "/planes", label: "Precios" },
];

export function ClasesTabs({ slug }: { slug: string }) {
  const path = usePathname();
  const base = `/club/${slug}/panel/clases`;
  const activo = (seg: string) =>
    seg === "" ? !TABS.some((t) => t.seg && path.startsWith(base + t.seg)) : path.startsWith(base + seg);
  return (
    <div className="-mx-1 mb-5 flex gap-1 overflow-x-auto px-1">
      {TABS.map((t) => (
        <Link
          key={t.seg}
          href={base + t.seg}
          className={[
            "shrink-0 rounded-full border px-4 py-1.5 text-sm font-medium",
            activo(t.seg)
              ? "border-brand-400/40 bg-brand-500/15 text-brand-200"
              : "border-white/10 text-slate-300 hover:bg-white/5",
          ].join(" ")}
        >
          {t.label}
        </Link>
      ))}
    </div>
  );
}
