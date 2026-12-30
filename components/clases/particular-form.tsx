"use client";

import { useState } from "react";
import { ActionForm } from "@/components/ui/action-form";
import { MoneyInput } from "@/components/ui/money-input";
import { PersonaPicker } from "@/components/panel/persona-picker";
import { RepetirDias } from "@/components/clases/repetir-dias";
import { precioParticular, type PreciosClub, type PrecioPersona } from "@/lib/clases-precios";

type Persona = {
  id: string;
  name: string;
  phone: string | null;
  type: "ALUMNO" | "JUGADOR";
  discountPct?: number | null;
  privatePriceCents?: number | null;
};

const inputClass =
  "w-full rounded-xl border border-white/15 bg-surface px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-brand-400 focus:outline-none";
const labelClass = "flex flex-col gap-1 text-xs font-medium text-slate-400";
const fmt = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });
const toMin = (t: string) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

export function ParticularForm({
  slug,
  today,
  courts,
  profes,
  defaultProfe,
  precios,
  action,
  buscar,
}: {
  slug: string;
  today: string;
  courts: { id: string; name: string }[];
  profes: string[];
  defaultProfe: string;
  precios: PreciosClub;
  action: (fd: FormData) => Promise<{ error?: string }>;
  buscar: (slug: string, q: string) => Promise<Persona[]>;
}) {
  const [n, setN] = useState(1);
  const [sel, setSel] = useState<(PrecioPersona | null)[]>([null, null, null]);
  const [start, setStart] = useState("18:00");
  const [end, setEnd] = useState("19:00");

  const s = toMin(start);
  const e = toMin(end);
  const minutes = s !== null && e !== null && e > s ? e - s : 60;
  const sug = precioParticular(precios, sel.slice(0, n).map((p) => p ?? {}), minutes);
  const sinLista = precios.p1 === null;

  return (
    <ActionForm action={action} onOk={() => setSel([null, null, null])} submitLabel="Agendar clase" reset okText="✓ Clase agendada." className="grid gap-3 sm:grid-cols-3" footerClass="sm:col-span-3">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="people" value={n} />
      {sug.total !== null && <input type="hidden" name="partes" value={JSON.stringify(sug.porPersona)} />}

      <div className="flex flex-wrap items-center gap-2 sm:col-span-3">
        <span className="text-xs font-medium text-slate-400">Alumnos:</span>
        {[1, 2, 3].map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setN(k)}
            className={[
              "rounded-lg border px-3 py-1.5 text-sm font-medium",
              n === k ? "border-brand-400/50 bg-brand-500/20 text-brand-100" : "border-white/10 text-slate-300 hover:bg-white/5",
            ].join(" ")}
          >
            {k === 1 ? "Individual" : `De a ${k}`}
          </button>
        ))}
      </div>

      {[0, 1, 2].slice(0, n).map((i) => {
        const suf = i === 0 ? "" : String(i + 1);
        return (
          <div key={i} className="grid gap-2 sm:col-span-3 sm:grid-cols-2">
            <PersonaPicker
              slug={slug}
              search={buscar}
              label={n === 1 ? "Alumno" : `Alumno ${i + 1}`}
              nameField={`customerName${suf}`}
              phoneField={`customerPhone${suf}`}
              idField={`customerId${suf}`}
              inputClass={inputClass}
              labelClass={labelClass}
              onSelect={(p) => setSel((xs) => xs.map((x, j) => (j === i ? p : x)))}
            />
          </div>
        );
      })}

      <label className={labelClass}>
        Fecha
        <input type="date" name="date" required min={today} defaultValue={today} className={inputClass} />
      </label>
      <label className={labelClass}>
        Desde
        <input type="time" name="start" required step={900} value={start} onChange={(ev) => setStart(ev.target.value)} className={inputClass} />
      </label>
      <label className={labelClass}>
        Hasta
        <input type="time" name="end" required step={900} value={end} onChange={(ev) => setEnd(ev.target.value)} className={inputClass} />
      </label>
      <label className={labelClass}>
        Cancha
        <select name="courtId" className={inputClass}>
          {courts.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label className={labelClass}>
        Profe
        <input name="instructor" maxLength={60} defaultValue={defaultProfe} list="profes" className={inputClass} />
        <datalist id="profes">
          {profes.map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>
      </label>
      <label className={labelClass}>
        Precio total
        <MoneyInput key={sug.total ?? "x"} name="price" defaultValue={(sug.total ?? 0) / 100} />
        <span className="text-[11px] font-normal text-slate-500">
          {sinLista
            ? "Cargá la lista de precios en Clases › Precios para que se calcule solo."
            : sug.total === null
              ? "Falta el precio para esa cantidad de alumnos."
              : n > 1
                ? `Sugerido: ${sug.porPersona.map((x) => fmt.format((x ?? 0) / 100)).join(" + ")}`
                : "Sugerido según la lista y el precio especial del alumno."}
        </span>
      </label>
      <div className="sm:col-span-3">
        <RepetirDias />
      </div>
    </ActionForm>
  );
}
