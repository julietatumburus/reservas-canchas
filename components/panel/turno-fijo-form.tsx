"use client";

import { useRef, useState, useTransition } from "react";
import { DAYS } from "@/lib/slots";
import type { PersonaLite } from "@/lib/customers";
import { PersonaPicker } from "@/components/panel/persona-picker";

type Court = { id: string; name: string };
type ReservaResult = { error?: string };

const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const DURACIONES = [60, 90, 120];

export function TurnoFijoForm({
  slug,
  courts,
  today,
  crearAction,
  buscarAction,
}: {
  slug: string;
  courts: Court[];
  today: string;
  crearAction: (fd: FormData) => Promise<ReservaResult>;
  buscarAction: (slug: string, q: string) => Promise<PersonaLite[]>;
}) {
  const [formKey, setFormKey] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [pending, start] = useTransition();
  const [pesos, setPesos] = useState(0);
  const [kind, setKind] = useState<"COURT" | "CLASS">("COURT");

  function onSubmit(fd: FormData) {
    setError(null);
    setOk(false);
    start(async () => {
      const res = await crearAction(fd);
      if (res?.error) {
        setError(res.error);
      } else {
        formRef.current?.reset();
        setFormKey((k) => k + 1);
        setPesos(0);
        setKind("COURT");
        setOk(true);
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
      <input type="hidden" name="priceCents" value={Math.round(pesos * 100)} />
      <input type="hidden" name="kind" value={kind} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-semibold text-white">
          {kind === "CLASS" ? "Nueva clase fija" : "Nuevo turno fijo"}
        </p>
        <div className="flex gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1">
          {(["COURT", "CLASS"] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setKind(k)}
              className={[
                "rounded-lg px-3 py-1.5 text-sm",
                k === kind ? "bg-brand-500/20 text-white" : "text-slate-300 hover:bg-white/5",
              ].join(" ")}
            >
              {k === "COURT" ? "Alquiler" : "Clase"}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-xs text-slate-400">
          Cancha
          <select name="courtId" required className={inputClass} defaultValue="">
            <option value="" disabled>
              Elegí una cancha
            </option>
            {courts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-slate-400">
          Día
          <select name="dayOfWeek" className={inputClass} defaultValue="2">
            {DAY_ORDER.map((d) => (
              <option key={d} value={d}>
                {DAYS[d]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-slate-400">
          Hora de inicio
          <input type="time" name="start" required defaultValue="20:00" className={inputClass} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-slate-400">
          Duración
          <select name="duration" className={inputClass} defaultValue="90">
            {DURACIONES.map((m) => (
              <option key={m} value={m}>
                {m} min
              </option>
            ))}
          </select>
        </label>
        <PersonaPicker
          key={formKey}
          slug={slug}
          search={buscarAction}
          label={kind === "CLASS" ? "Alumno / grupo" : "Alumno o jugador"}
          inputClass={inputClass}
        />
        {kind === "CLASS" && (
          <label className="flex flex-col gap-1 text-xs text-slate-400">
            Profesor
            <input name="instructor" placeholder="Nombre del profe" className={inputClass} />
          </label>
        )}
        <label className="flex flex-col gap-1 text-xs text-slate-400">
          {kind === "CLASS" ? "Precio de la clase ($)" : "Precio ($)"}
          <input
            type="number"
            min={0}
            step={1}
            value={pesos}
            onChange={(e) => setPesos(Number(e.target.value))}
            className={inputClass}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-slate-400">
          Desde
          <input type="date" name="validFrom" required defaultValue={today} className={inputClass} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-slate-400">
          Hasta (opcional)
          <input type="date" name="validUntil" className={inputClass} />
        </label>
      </div>

      {error && <p className="text-xs text-red-300">{error}</p>}
      {ok && <p className="text-xs text-accent-300">Listo, quedó creado.</p>}

      <button
        type="submit"
        disabled={pending}
        className="rounded-xl bg-gradient-to-r from-brand-400 to-accent-400 px-5 py-2.5 text-sm font-semibold text-[#06121f] disabled:opacity-60"
      >
        {pending ? "Guardando…" : "Crear turno fijo"}
      </button>
    </form>
  );
}

const inputClass =
  "w-full rounded-xl border border-white/15 bg-surface px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-brand-400 focus:outline-none";
