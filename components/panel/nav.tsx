"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BoltIcon, CalendarIcon, ChartIcon, MenuIcon, RacketIcon } from "@/components/icons";

const items = [
  { seg: "", label: "Resumen", exact: true },
  { seg: "/reservas", label: "Reservas", exact: false },
  { seg: "/clases", label: "Clases", exact: false },
  { seg: "/recaudacion", label: "Recaudación", exact: false },
  { seg: "/clientes", label: "Alumnos y jugadores", exact: false },
  { seg: "/canchas", label: "Canchas", exact: false },
  { seg: "/tarifas", label: "Tarifas", exact: false },
  { seg: "/cierres", label: "Cierres", exact: false },
  { seg: "/ajustes", label: "Ajustes", exact: false },
];

// En el celular: barra inferior tipo app con las 4 secciones más usadas + "Más".
const TABS = [
  { seg: "", label: "Inicio", exact: true, Icon: BoltIcon },
  { seg: "/reservas", label: "Reservas", exact: false, Icon: CalendarIcon },
  { seg: "/clases", label: "Clases", exact: false, Icon: RacketIcon },
  { seg: "/recaudacion", label: "Caja", exact: false, Icon: ChartIcon },
];
const MAS = items.filter((i) => !TABS.some((t) => t.seg === i.seg));

export function PanelNav({ slug }: { slug: string }) {
  const path = usePathname();
  const base = `/club/${slug}/panel`;
  const [mas, setMas] = useState(false);
  const isActive = (seg: string, exact: boolean) =>
    exact ? path === `${base}${seg}` : path.startsWith(`${base}${seg}`);
  const masActivo = MAS.some((i) => isActive(i.seg, i.exact));

  return (
    <>
      {/* Escritorio / tablet: menú lateral */}
      <nav className="hidden flex-col gap-1 sm:flex">
        {items.map((it) => {
          const href = `${base}${it.seg}`;
          const active = isActive(it.seg, it.exact);
          return (
            <Link
              key={href}
              href={href}
              className={[
                "rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                active ? "bg-brand-500/15 text-brand-200" : "text-slate-300 hover:bg-white/5 hover:text-white",
              ].join(" ")}
            >
              {it.label}
            </Link>
          );
        })}
      </nav>

      {/* Celular: barra inferior */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-bg-soft/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden">
        <div className="grid grid-cols-5">
          {TABS.map(({ seg, label, exact, Icon }) => {
            const active = isActive(seg, exact);
            return (
              <Link
                key={seg}
                href={`${base}${seg}`}
                onClick={() => setMas(false)}
                className={[
                  "flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium",
                  active ? "text-brand-200" : "text-slate-400",
                ].join(" ")}
              >
                <Icon width={22} height={22} />
                {label}
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setMas((v) => !v)}
            className={[
              "flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium",
              masActivo || mas ? "text-brand-200" : "text-slate-400",
            ].join(" ")}
          >
            <MenuIcon width={22} height={22} />
            Más
          </button>
        </div>
      </nav>

      {mas && (
        <div className="fixed inset-0 z-30 bg-black/50 sm:hidden" onClick={() => setMas(false)}>
          <div
            className="absolute inset-x-0 bottom-0 rounded-t-2xl border-t border-white/10 bg-bg-soft px-4 pt-4 pb-[calc(env(safe-area-inset-bottom)+5rem)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/15" />
            <div className="grid grid-cols-2 gap-2">
              {MAS.map((it) => {
                const active = isActive(it.seg, it.exact);
                return (
                  <Link
                    key={it.seg}
                    href={`${base}${it.seg}`}
                    onClick={() => setMas(false)}
                    className={[
                      "rounded-xl border px-4 py-3.5 text-sm font-medium",
                      active
                        ? "border-brand-400/40 bg-brand-500/15 text-brand-200"
                        : "border-white/10 bg-white/[0.03] text-slate-200",
                    ].join(" ")}
                  >
                    {it.label}
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
