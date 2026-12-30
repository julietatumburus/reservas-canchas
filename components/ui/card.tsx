import type { ReactNode } from "react";

const Chevron = () => (
  <svg
    aria-hidden
    viewBox="0 0 20 20"
    className="h-5 w-5 shrink-0 text-slate-400 transition-transform group-open/card:rotate-180"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
  >
    <path d="m5 8 5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/**
 * Tarjeta que se abre y cierra tocando el título (pensada para el celular:
 * la pantalla muestra solo los títulos y cada uno abre lo suyo).
 */
export function Card({
  title,
  count,
  hint,
  defaultOpen = false,
  children,
  id,
}: {
  title: string;
  count?: string | number;
  hint?: string;
  defaultOpen?: boolean;
  children: ReactNode;
  id?: string;
}) {
  return (
    <details id={id} open={defaultOpen} className="group/card rounded-2xl border border-white/8 bg-surface/50">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-4 sm:px-5 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="block text-base font-semibold text-white">
            {title}
            {count !== undefined && <span className="ml-2 text-sm font-normal text-slate-400">({count})</span>}
          </span>
          {hint && <span className="mt-0.5 block text-xs text-slate-500">{hint}</span>}
        </span>
        <Chevron />
      </summary>
      <div className="border-t border-white/5 px-4 pb-4 pt-3 sm:px-5">{children}</div>
    </details>
  );
}

/** Botón grande "+ Agregar…" que despliega su formulario abajo. */
export function AddPanel({
  label,
  defaultOpen = false,
  children,
  id,
}: {
  label: string;
  defaultOpen?: boolean;
  children: ReactNode;
  id?: string;
}) {
  return (
    <details id={id} open={defaultOpen} className="group/add rounded-2xl border border-dashed border-brand-400/30 bg-brand-500/[0.04]">
      <summary className="flex cursor-pointer list-none items-center justify-center gap-2 px-4 py-3.5 text-sm font-semibold text-brand-200 group-open/add:justify-between [&::-webkit-details-marker]:hidden">
        <span>
          <span className="group-open/add:hidden">+ </span>
          {label}
        </span>
        <span className="hidden text-xs font-normal text-slate-400 group-open/add:inline">Cerrar ✕</span>
      </summary>
      <div className="px-4 pb-4">{children}</div>
    </details>
  );
}
