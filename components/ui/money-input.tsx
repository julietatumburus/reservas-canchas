"use client";

import { useState } from "react";

const fmt = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });

/**
 * Input de pesos con separador de miles ("$ 5.000"). Al form manda el número
 * limpio (5000) en un input oculto con el `name` dado.
 */
export function MoneyInput({
  name,
  defaultValue = 0,
  disabled,
  className = "",
  placeholder = "0",
  max = 99_999_999,
}: {
  name: string;
  defaultValue?: number;
  disabled?: boolean;
  className?: string;
  placeholder?: string;
  max?: number;
}) {
  const [value, setValue] = useState<number | null>(defaultValue || null);

  return (
    <div className={`relative ${className}`}>
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">
        $
      </span>
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        disabled={disabled}
        placeholder={placeholder}
        value={value === null ? "" : fmt.format(value)}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, "");
          setValue(digits ? Math.min(Number(digits), max) : null);
        }}
        className="block w-full rounded-xl border border-white/15 bg-surface py-2.5 pl-7 pr-3 text-sm text-white tabular-nums placeholder:text-slate-500 focus:border-brand-400 focus:outline-none disabled:opacity-60"
      />
      <input type="hidden" name={name} value={value ?? 0} />
    </div>
  );
}
