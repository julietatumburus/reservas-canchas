"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { DAYS } from "@/lib/slots";
import { MoneyInput } from "@/components/ui/money-input";
import { PersonaPicker } from "@/components/panel/persona-picker";
import type { PersonaLite } from "@/lib/customers";

type Result = { error?: string; nuevoId?: string };

const inputClass =
  "w-full rounded-xl border border-white/15 bg-surface px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-brand-400 focus:outline-none";
const labelClass = "block text-xs font-medium text-slate-400";

export function EditarFijoForm({
  slug,
  fijo,
  courts,
  action,
  buscarAction,
}: {
  slug: string;
  fijo: {
    id: string;
    kind: "COURT" | "CLASS";
    courtId: string;
    dayOfWeek: number;
    start: string;
    duration: number;
    customerName: string;
    customerPhone: string;
    customerId: string;
    instructor: string;
    notes: string;
    pricePesos: number;
    validUntil: string;
  };
  courts: { id: string; name: string }[];
  action: (fd: FormData) => Promise<Result>;
  buscarAction: (slug: string, q: string) => Promise<PersonaLite[]>;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [pending, start] = useTransition();
  const durations = [60, 90, 120].includes(fijo.duration) ? [60, 90, 120] : [fijo.duration, 60, 90, 120];

  function onSubmit(fd: FormData) {
    setError(null);
    setOk(false);
    start(async () => {
      const res = await action(fd);
      if (res?.error) setError(res.error);
      else if (res?.nuevoId) {
        // Cambió horario/precio de un fijo con historial: sigue en el nuevo.
        router.replace(`/club/${slug}/panel/reservas/fijos/${res.nuevoId}?cambiado=1`);
      } else {
        setOk(true);
        router.refresh();
      }
    });
  }

  return (
    <form action={onSubmit} className="space-y-4 rounded-2xl border border-white/8 bg-surface/50 p-5">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="id" value={fijo.id} />

      <PersonaPicker
        slug={slug}
        search={buscarAction}
        label={fijo.kind === "CLASS" ? "Alumno / grupo" : "Alumno o jugador"}
        defaultName={fijo.customerName}
        defaultPhone={fijo.customerPhone}
        defaultId={fijo.customerId}
        inputClass={inputClass}
        labelClass="flex flex-col gap-1 text-xs font-medium text-slate-400"
      />

      {fijo.kind === "CLASS" && (
        <label className={labelClass}>
          Profesor
          <input name="instructor" defaultValue={fijo.instructor} className={inputClass + " mt-1"} />
        </label>
      )}

      <div className="grid grid-cols-2 gap-3">
        <label className={labelClass}>
          Cancha
          <select name="courtId" defaultValue={fijo.courtId} className={inputClass + " mt-1"}>
            {courts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className={labelClass}>
          Día
          <select name="dayOfWeek" defaultValue={fijo.dayOfWeek} className={inputClass + " mt-1"}>
            {DAYS.map((d, i) => (
              <option key={i} value={i}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <label className={labelClass}>
          Arranca
          <input type="time" name="start" step={1800} required defaultValue={fijo.start} className={inputClass + " mt-1"} />
        </label>
        <label className={labelClass}>
          Duración
          <select name="duration" defaultValue={fijo.duration} className={inputClass + " mt-1"}>
            {durations.map((m) => (
              <option key={m} value={m}>
                {m === 60 ? "1 hora" : m === 90 ? "1 h 30" : m === 120 ? "2 horas" : `${m} min`}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className={labelClass}>
          Precio por turno
          <MoneyInput name="price" defaultValue={fijo.pricePesos} className="mt-1" />
        </label>
        <label className={labelClass}>
          Hasta (opcional)
          <input type="date" name="validUntil" defaultValue={fijo.validUntil} className={inputClass + " mt-1"} />
        </label>
      </div>

      <label className={labelClass}>
        Notas (opcional)
        <textarea
          name="notes"
          rows={2}
          maxLength={500}
          defaultValue={fijo.notes}
          placeholder="Ej.: paga en efectivo, trae paletas…"
          className={inputClass + " mt-1"}
        />
      </label>

      {error && <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300">{error}</p>}
      {ok && <p className="rounded-lg bg-emerald-500/10 px-3 py-2 text-sm text-emerald-300">✓ Cambios guardados.</p>}

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-xl bg-gradient-to-r from-brand-400 to-accent-400 px-4 py-3 text-sm font-semibold text-[#06121f] disabled:opacity-60"
      >
        {pending ? "Guardando…" : "Guardar cambios"}
      </button>
    </form>
  );
}
