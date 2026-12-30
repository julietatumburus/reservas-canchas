"use client";

import { useState } from "react";

const DIAS = [
  { d: 1, l: "Lun" },
  { d: 2, l: "Mar" },
  { d: 3, l: "Mié" },
  { d: 4, l: "Jue" },
  { d: 5, l: "Vie" },
  { d: 6, l: "Sáb" },
  { d: 0, l: "Dom" },
];

/** "Se repite todas las semanas" + qué días (manda `semanal=1` y `days`). */
export function RepetirDias() {
  const [semanal, setSemanal] = useState(false);
  const [days, setDays] = useState<number[]>([]);
  return (
    <div className="space-y-2">
      <label className="flex items-center gap-2 text-sm text-slate-300">
        <input
          type="checkbox"
          name="semanal"
          value="1"
          checked={semanal}
          onChange={(e) => setSemanal(e.target.checked)}
          className="h-4 w-4 accent-brand-400"
        />
        Se repite todas las semanas
      </label>
      {semanal && (
        <div>
          <p className="text-xs text-slate-400">¿Qué días? (si no tocás ninguno, el día de la fecha elegida)</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {DIAS.map(({ d, l }) => {
              const on = days.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setDays((ds) => (ds.includes(d) ? ds.filter((x) => x !== d) : [...ds, d]))}
                  className={[
                    "min-w-11 rounded-lg border px-2.5 py-2 text-sm font-medium",
                    on ? "border-brand-400/50 bg-brand-500/20 text-brand-100" : "border-white/10 text-slate-300 hover:bg-white/5",
                  ].join(" ")}
                >
                  {l}
                </button>
              );
            })}
          </div>
          {days.map((d) => (
            <input key={d} type="hidden" name="days" value={d} />
          ))}
        </div>
      )}
    </div>
  );
}
