"use client";

import { useActionState, useState } from "react";
import { crearInvitacion, type InviteState } from "@/app/admin/user-actions";
import { SubmitButton } from "@/components/ui/submit-button";

export function InviteForm() {
  const [state, action] = useActionState<InviteState, FormData>(crearInvitacion, {});
  const [copiado, setCopiado] = useState(false);

  return (
    <div className="rounded-2xl border border-white/8 bg-surface/40 p-5">
      <form action={action} className="flex flex-wrap items-end gap-3">
        <label className="flex-1 min-w-56">
          <span className="mb-1.5 block text-xs font-medium text-slate-400">Para quién (nota interna)</span>
          <input
            name="note"
            placeholder="Club La Quinta · Juan"
            className="w-full rounded-lg border border-white/15 bg-surface px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-brand-400 focus:outline-none"
          />
        </label>
        <label>
          <span className="mb-1.5 block text-xs font-medium text-slate-400">Vence en (días)</span>
          <input
            name="days"
            type="number"
            min={1}
            max={60}
            step={1}
            defaultValue={14}
            className="w-28 rounded-lg border border-white/15 bg-surface px-3 py-2 text-sm text-white focus:border-brand-400 focus:outline-none"
          />
        </label>
        <SubmitButton
          pendingText="Generando…"
          className="rounded-lg bg-gradient-to-r from-brand-400 to-accent-400 px-4 py-2 text-sm font-semibold text-[#06121f]"
        >
          Generar link
        </SubmitButton>
      </form>

      {state.link && (
        <div className="mt-4 rounded-xl border border-accent-400/30 bg-accent-400/5 p-3">
          <p className="text-xs text-slate-300">
            Link de un solo uso. Copialo ahora: por seguridad no se vuelve a mostrar.
          </p>
          <div className="mt-2 flex gap-2">
            <input
              readOnly
              value={state.link}
              onFocus={(e) => e.currentTarget.select()}
              className="flex-1 rounded-lg border border-white/15 bg-bg px-3 py-2 font-mono text-xs text-accent-200"
            />
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(state.link!);
                setCopiado(true);
              }}
              className="rounded-lg bg-white/10 px-3 py-2 text-xs font-medium text-white hover:bg-white/15"
            >
              {copiado ? "¡Copiado!" : "Copiar"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
