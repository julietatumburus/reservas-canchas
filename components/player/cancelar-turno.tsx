"use client";

import { useState, useTransition } from "react";
import { formatCents } from "@/lib/slots";

type Result = { error?: string; aviso?: string };

/** Botón "Cancelar" de Mis turnos con confirmación y aviso de la seña. */
export function CancelarTurno({
  id,
  senaCents,
  limitHours,
  action,
}: {
  id: string;
  senaCents: number | null; // seña pagada por MP (se devuelve al cancelar)
  limitHours: number;
  action: (fd: FormData) => Promise<Result>;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [done, setDone] = useState<string | null>(null);

  function confirmar() {
    setError(null);
    const fd = new FormData();
    fd.set("id", id);
    start(async () => {
      const res = await action(fd);
      if (res?.error) {
        setError(res.error);
        return;
      }
      if (res?.aviso) setDone(res.aviso);
      else setOpen(false);
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-lg border border-red-500/25 px-3 py-1.5 text-xs font-medium text-red-300 hover:bg-red-500/10"
      >
        Cancelar
      </button>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] sm:items-center"
          onClick={() => {
            if (pending) return;
            setDone(null);
            setOpen(false);
          }}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-white/10 bg-bg-soft p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            {done ? (
              <div className="text-center">
                <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-emerald-500/15 text-xl text-emerald-300">
                  ✓
                </span>
                <p className="mt-3 text-sm text-slate-200">{done}</p>
                <button
                  type="button"
                  onClick={() => {
                    setDone(null);
                    setOpen(false);
                  }}
                  className="mt-4 w-full rounded-xl bg-white/10 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/15"
                >
                  Listo
                </button>
              </div>
            ) : (
              <>
            <p className="text-base font-semibold text-white">¿Cancelar este turno?</p>
            <p className="mt-2 text-sm text-slate-300">
              {senaCents ? (
                <>
                  Te devolvemos la seña de{" "}
                  <b className="text-emerald-300">{formatCents(senaCents)}</b> a tu Mercado Pago. Puede
                  tardar unos días en verse.
                </>
              ) : (
                "El horario queda libre para otra persona."
              )}
            </p>
            {error && (
              <p className="mt-3 rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300">{error}</p>
            )}
            <div className="mt-4 space-y-2">
              <button
                type="button"
                disabled={pending}
                onClick={confirmar}
                className="w-full rounded-xl bg-red-500/90 px-4 py-3 text-sm font-semibold text-white hover:bg-red-500 disabled:opacity-60"
              >
                {pending ? "Cancelando…" : senaCents ? "Sí, cancelar y devolver la seña" : "Sí, cancelar"}
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => setOpen(false)}
                className="w-full rounded-xl border border-white/15 px-4 py-3 text-sm font-medium text-slate-200 hover:bg-white/5"
              >
                No, mantener el turno
              </button>
            </div>
            <p className="mt-3 text-center text-[11px] text-slate-500">
              Se puede cancelar hasta {limitHours} h antes del turno.
            </p>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
