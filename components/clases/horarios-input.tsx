"use client";

import { useState } from "react";

export type HorarioRow = { days: number[]; start: string; end: string; courtId: string };

const DIAS = [
  { d: 1, l: "Lun" },
  { d: 2, l: "Mar" },
  { d: 3, l: "Mié" },
  { d: 4, l: "Jue" },
  { d: 5, l: "Vie" },
  { d: 6, l: "Sáb" },
  { d: 0, l: "Dom" },
];

const inputClass =
  "w-full rounded-xl border border-white/15 bg-surface px-3 py-2.5 text-sm text-white focus:border-brand-400 focus:outline-none";
const labelClass = "flex flex-col gap-1 text-xs font-medium text-slate-400";

/**
 * Carga de horarios de un grupo: cada fila = varios días con el mismo horario
 * (desde–hasta) en una cancha. "+ Otro horario" para días con otra hora.
 * Manda todo como JSON en el campo `name` (por defecto "horarios").
 */
export function HorariosInput({
  courts,
  name = "horarios",
  defaultStart = "17:30",
  defaultEnd = "18:30",
  required = false,
}: {
  courts: { id: string; name: string }[];
  name?: string;
  defaultStart?: string;
  defaultEnd?: string;
  required?: boolean;
}) {
  const nueva = (): HorarioRow => ({ days: [], start: defaultStart, end: defaultEnd, courtId: courts[0]?.id ?? "" });
  const [rows, setRows] = useState<HorarioRow[]>([nueva()]);
  const set = (i: number, patch: Partial<HorarioRow>) =>
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const validas = rows.filter((r) => r.days.length > 0);

  return (
    <div className="space-y-3">
      <input type="hidden" name={name} value={JSON.stringify(validas)} />
      {rows.map((r, i) => (
        <div key={i} className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-400">Días</span>
            {rows.length > 1 && (
              <button type="button" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} className="text-xs text-slate-500 hover:text-red-300">
                Quitar
              </button>
            )}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {DIAS.map(({ d, l }) => {
              const on = r.days.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    setRows((rs) =>
                      rs.map((x, j) =>
                        j === i ? { ...x, days: x.days.includes(d) ? x.days.filter((y) => y !== d) : [...x.days, d] } : x,
                      ),
                    )
                  }
                  className={[
                    "min-w-11 rounded-lg border px-2.5 py-2 text-sm font-medium transition-colors",
                    on ? "border-brand-400/50 bg-brand-500/20 text-brand-100" : "border-white/10 text-slate-300 hover:bg-white/5",
                  ].join(" ")}
                >
                  {l}
                </button>
              );
            })}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <label className={labelClass}>
              Desde
              <input type="time" step={900} value={r.start} onChange={(e) => set(i, { start: e.target.value })} className={inputClass} />
            </label>
            <label className={labelClass}>
              Hasta
              <input type="time" step={900} value={r.end} onChange={(e) => set(i, { end: e.target.value })} className={inputClass} />
            </label>
            <label className={labelClass + " col-span-2 sm:col-span-1"}>
              Cancha
              <select value={r.courtId} onChange={(e) => set(i, { courtId: e.target.value })} className={inputClass}>
                {courts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => setRows((rs) => [...rs, { ...nueva(), start: rs[rs.length - 1]?.start ?? defaultStart, end: rs[rs.length - 1]?.end ?? defaultEnd }])}
          className="rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/5"
        >
          + Otro horario (otros días u otra hora)
        </button>
        {required && validas.length === 0 && <span className="text-xs text-amber-300">Tocá al menos un día.</span>}
      </div>
    </div>
  );
}
