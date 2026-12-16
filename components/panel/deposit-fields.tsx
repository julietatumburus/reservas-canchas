"use client";

import { useState } from "react";
import { MoneyInput } from "@/components/ui/money-input";

type Mode = "NONE" | "PERCENT" | "FIXED";

const field =
  "block w-full rounded-xl border border-white/15 bg-surface px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-brand-400 focus:outline-none disabled:opacity-60";

/** Modo de seña + el campo que corresponde (porcentaje o monto fijo). */
export function DepositFields({
  mode,
  percent,
  amountPesos,
  disabled,
}: {
  mode: Mode;
  percent: number;
  amountPesos: number;
  disabled?: boolean;
}) {
  const [m, setM] = useState<Mode>(mode);
  const [pct, setPct] = useState(percent);

  return (
    <div className="mt-4 space-y-4">
      <label className="block">
        <span className="mb-1.5 block text-xs font-medium text-slate-400">Modo</span>
        <select
          name="depositMode"
          value={m}
          onChange={(e) => setM(e.target.value as Mode)}
          disabled={disabled}
          className={field}
        >
          <option value="NONE">Sin seña (turno confirmado al instante)</option>
          <option value="PERCENT">Porcentaje del precio</option>
          <option value="FIXED">Monto fijo</option>
        </select>
      </label>

      {m === "PERCENT" && (
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-slate-400">Porcentaje del turno</span>
          <div className="relative w-40">
            <input
              type="number"
              min={0}
              max={100}
              step={1}
              value={pct}
              onChange={(e) => setPct(Number(e.target.value))}
              disabled={disabled}
              className={field + " pr-8 tabular-nums"}
            />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">
              %
            </span>
          </div>
        </label>
      )}
      {/* Siempre se envía, para no perder el valor al cambiar de modo. */}
      <input type="hidden" name="depositPercent" value={pct} />

      <div className={m === "FIXED" ? "block" : "hidden"}>
        <span className="mb-1.5 block text-xs font-medium text-slate-400">Monto fijo de la seña</span>
        <MoneyInput name="depositAmount" defaultValue={amountPesos} disabled={disabled} className="w-48" />
        <span className="mt-1.5 block text-[11px] text-slate-500">
          Si el turno sale menos que esto, se cobra el precio del turno.
        </span>
      </div>
    </div>
  );
}
