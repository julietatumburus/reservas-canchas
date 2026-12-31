import Link from "next/link";
import { SPORT, type Sport } from "@/lib/sports";

/** Chips "Todos / Pádel / Tenis" (solo si el club tiene más de un deporte). */
export function SportFilter({
  sports,
  active,
  href,
}: {
  sports: Sport[];
  active: Sport | null;
  /** Arma el link con el deporte elegido (null = todos). */
  href: (s: Sport | null) => string;
}) {
  if (sports.length < 2) return null;
  const cls = (on: boolean, extra = "") =>
    `rounded-full border px-3.5 py-1.5 text-sm font-medium ${on ? extra || "border-brand-400/40 bg-brand-500/15 text-brand-100" : "border-white/10 text-slate-300 hover:bg-white/5"}`;
  return (
    <div className="flex flex-wrap gap-2">
      <Link href={href(null)} className={cls(active === null)}>
        Todos
      </Link>
      {sports.map((s) => (
        <Link key={s} href={href(s)} className={cls(active === s, SPORT[s].chip)}>
          {SPORT[s].icon} {SPORT[s].label}
        </Link>
      ))}
    </div>
  );
}

/** Etiqueta chica de deporte. */
export function SportBadge({ sport, className = "" }: { sport: Sport; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium ${SPORT[sport].chip} ${className}`}>
      {SPORT[sport].icon} {SPORT[sport].label}
    </span>
  );
}
