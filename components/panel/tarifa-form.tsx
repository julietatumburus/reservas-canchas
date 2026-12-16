"use client";

import { useRef, useState, useTransition } from "react";
import { MoneyInput } from "@/components/ui/money-input";

type Result = { error?: string };

const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const DAY_SHORT: Record<number, string> = {
  0: "Dom",
  1: "Lun",
  2: "Mar",
  3: "Mié",
  4: "Jue",
  5: "Vie",
  6: "Sáb",
};
const SPORT_LABEL: Record<string, string> = {
  PADEL: "Pádel",
  TENIS: "Tenis",
  FUTBOL: "Fútbol",
  OTRO: "Otro",
};

export function TarifaForm({
  slug,
  sports,
  crearAction,
}: {
  slug: string;
  sports: string[];
  crearAction: (fd: FormData) => Promise<Result>;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [resetKey, setResetKey] = useState(0);

  function onSubmit(fd: FormData) {
    setError(null);
    start(async () => {
      const res = await crearAction(fd);
      if (res?.error) setError(res.error);
      else {
        formRef.current?.reset();
        setResetKey((k) => k + 1);
      }
    });
  }

  return (
    <form
      ref={formRef}
      action={onSubmit}
      className="space-y-4 rounded-2xl border border-white/8 bg-surface/50 p-5"
    >
      <input type="hidden" name="slug" value={slug} />
      <p className="text-sm font-semibold text-white">Nueva franja con otro precio</p>

      <div>
        <span className="mb-1.5 block text-xs font-medium text-slate-400">Días</span>
        <div className="flex flex-wrap gap-2">
          {DAY_ORDER.map((d) => (
            <label
              key={d}
              className="flex cursor-pointer items-center gap-2 rounded-lg border border-white/15 bg-surface px-3 py-2 text-sm text-slate-200 has-[:checked]:border-brand-400 has-[:checked]:bg-brand-500/15"
            >
              <input
                type="checkbox"
                name="dias"
                value={d}
                defaultChecked
                className="accent-brand-400"
              />
              {DAY_SHORT[d]}
            </label>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <label className="flex flex-col gap-1 text-xs text-slate-400">
          Desde
          <input type="time" name="start" required defaultValue="09:00" className={inputClass} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-slate-400">
          Hasta
          <input type="time" name="end" required defaultValue="12:00" className={inputClass} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-slate-400">
          Precio por hora
          <MoneyInput key={resetKey} name="hourly" placeholder="30.000" />
        </label>
        <label className="flex flex-col gap-1 text-xs text-slate-400">
          Aplica a
          <select name="sport" defaultValue="" className={inputClass}>
            <option value="">Todas las canchas</option>
            {sports.map((s) => (
              <option key={s} value={s}>
                Solo {SPORT_LABEL[s] ?? s}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error && <p className="text-xs text-red-300">{error}</p>}

      <button
        type="submit"
        disabled={pending}
        className="rounded-xl bg-gradient-to-r from-brand-400 to-accent-400 px-5 py-2.5 text-sm font-semibold text-[#06121f] disabled:opacity-60"
      >
        {pending ? "Guardando…" : "Agregar franja"}
      </button>
    </form>
  );
}

const inputClass =
  "w-full rounded-xl border border-white/15 bg-surface px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-brand-400 focus:outline-none";
