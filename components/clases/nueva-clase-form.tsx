"use client";

import { useState } from "react";
import { ActionForm } from "@/components/ui/action-form";
import { MoneyInput } from "@/components/ui/money-input";
import { PersonaPicker } from "@/components/panel/persona-picker";
import { precioParticular, type PreciosClub, type PrecioPersona } from "@/lib/clases-precios";
import { SPORT, type Sport } from "@/lib/sports";

type Persona = {
  id: string;
  name: string;
  phone: string | null;
  type: "ALUMNO" | "JUGADOR";
  discountPct?: number | null;
  privatePriceCents?: number | null;
};
type Tipo = "particular" | "grupo";

const inputClass =
  "w-full rounded-xl border border-white/15 bg-surface px-3 py-3 text-base text-white placeholder:text-slate-500 focus:border-brand-400 focus:outline-none";
const labelClass = "flex flex-col gap-1 text-sm font-medium text-slate-300";
const fmt = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });
const DIAS = [
  { d: 1, l: "Lun" },
  { d: 2, l: "Mar" },
  { d: 3, l: "Mié" },
  { d: 4, l: "Jue" },
  { d: 5, l: "Vie" },
  { d: 6, l: "Sáb" },
  { d: 0, l: "Dom" },
];
const toMin = (t: string) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const toHHMM = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const dowOf = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();

/** Paso numerado con título grande. */
function Paso({ n, t, children }: { n: number; t: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-2xl border border-white/8 bg-surface/40 p-4">
      <h3 className="flex items-center gap-2 text-base font-semibold text-white">
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-500/25 text-sm text-brand-100">{n}</span>
        {t}
      </h3>
      {children}
    </section>
  );
}

function Opcion({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={[
        "rounded-xl border px-3 py-3 text-left text-sm font-medium",
        on ? "border-brand-400/60 bg-brand-500/20 text-white" : "border-white/10 text-slate-300 hover:bg-white/5",
      ].join(" ")}
    >
      {children}
    </button>
  );
}

/**
 * Un solo formulario para crear cualquier clase: particular (1 a 3 alumnos,
 * un día o todas las semanas) o grupo (todas las semanas, alumnos después).
 */
export function NuevaClaseForm({
  slug,
  fecha,
  hora,
  tipoInicial,
  courts,
  profes,
  precios,
  action,
  buscar,
}: {
  slug: string;
  fecha: string;
  hora: string;
  tipoInicial: Tipo;
  courts: { id: string; name: string; sport: Sport }[];
  profes: string[];
  precios: PreciosClub;
  action: (fd: FormData) => Promise<{ error?: string }>;
  buscar: (slug: string, q: string) => Promise<Persona[]>;
}) {
  const [tipo, setTipo] = useState<Tipo>(tipoInicial);
  const [n, setN] = useState(1);
  const [sel, setSel] = useState<(PrecioPersona | null)[]>([null, null, null]);
  const [date, setDate] = useState(fecha);
  const [start, setStart] = useState(hora);
  const [end, setEnd] = useState(() => {
    const m = toMin(hora);
    return m === null ? "19:00" : toHHMM(m + 60);
  });
  const [semanal, setSemanal] = useState(false);
  const [days, setDays] = useState<number[]>([dowOf(fecha)]);
  const [deporte, setDeporte] = useState<Sport>("TENIS");
  const [courtId, setCourtId] = useState(courts.find((c) => c.sport === "TENIS")?.id ?? "");
  const visibles = courts.filter((c) => c.sport === deporte);
  const elegirDeporte = (d: Sport) => {
    setDeporte(d);
    setCourtId(courts.find((c) => c.sport === d)?.id ?? "");
  };

  const repite = tipo === "grupo" || semanal;
  const s = toMin(start);
  const e = toMin(end);
  const minutes = s !== null && e !== null && e > s ? e - s : 60;
  const sug = precioParticular(precios, sel.slice(0, n).map((p) => p ?? {}), minutes);

  const cambiarFecha = (d: string) => {
    setDate(d);
    if (d) setDays([dowOf(d)]);
  };
  const cambiarDesde = (t: string) => {
    // "Hasta" se corre solo para mantener la duración.
    const viejo = toMin(start);
    const nuevo = toMin(t);
    const fin = toMin(end);
    setStart(t);
    if (viejo !== null && nuevo !== null && fin !== null && fin > viejo) setEnd(toHHMM(nuevo + (fin - viejo)));
  };

  return (
    <ActionForm
      action={action}
      submitLabel={tipo === "grupo" ? "Crear grupo" : "Crear clase"}
      pendingLabel="Creando…"
      className="space-y-3"
      buttonClass="w-full rounded-2xl bg-gradient-to-r from-brand-400 to-accent-400 py-4 text-base font-bold text-[#06121f] disabled:opacity-60"
    >
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="tipo" value={tipo} />
      <input type="hidden" name="courtId" value={courtId} />
      <input type="hidden" name="semanal" value={repite ? "1" : ""} />
      {repite && days.map((d) => <input key={d} type="hidden" name="days" value={d} />)}

      <Paso n={1} t="¿Qué clase es?">
        <div className="grid grid-cols-2 gap-2">
          <Opcion on={tipo === "particular"} onClick={() => setTipo("particular")}>
            <span className="block text-lg">👤</span>
            <span className="block font-semibold">Particular</span>
            <span className="block text-xs text-slate-400">1, 2 o 3 alumnos</span>
          </Opcion>
          <Opcion on={tipo === "grupo"} onClick={() => setTipo("grupo")}>
            <span className="block text-lg">👥</span>
            <span className="block font-semibold">Grupo</span>
            <span className="block text-xs text-slate-400">Varios alumnos, todas las semanas</span>
          </Opcion>
        </div>
      </Paso>

      {tipo === "particular" ? (
        <Paso n={2} t="¿Quién viene?">
          <input type="hidden" name="people" value={n} />
          {sug.total !== null && <input type="hidden" name="partes" value={JSON.stringify(sug.porPersona)} />}
          {[0, 1, 2].slice(0, n).map((i) => {
            const suf = i === 0 ? "" : String(i + 1);
            return (
              <PersonaPicker
                key={i}
                slug={slug}
                search={buscar}
                label={n === 1 ? "Nombre del alumno" : `Alumno ${i + 1}`}
                nameField={`customerName${suf}`}
                phoneField={`customerPhone${suf}`}
                idField={`customerId${suf}`}
                inputClass={inputClass}
                labelClass={labelClass}
                placeholder="Escribí el nombre"
                required
                onSelect={(p) => setSel((xs) => xs.map((x, j) => (j === i ? p : x)))}
              />
            );
          })}
          <p className="text-xs text-slate-500">Si es alguien nuevo, escribí el nombre y se crea solo.</p>
          <div className="flex flex-wrap gap-2">
            {n < 3 && (
              <button type="button" onClick={() => setN(n + 1)} className="rounded-xl border border-white/15 px-4 py-2.5 text-sm font-medium text-white hover:bg-white/5">
                + Sumar otro alumno
              </button>
            )}
            {n > 1 && (
              <button
                type="button"
                onClick={() => {
                  setSel((xs) => xs.map((x, j) => (j === n - 1 ? null : x)));
                  setN(n - 1);
                }}
                className="rounded-xl px-3 py-2.5 text-sm text-slate-400 hover:text-red-300"
              >
                Quitar el último
              </button>
            )}
          </div>
        </Paso>
      ) : (
        <Paso n={2} t="¿Cómo se llama el grupo?">
          <label className={labelClass}>
            Nombre
            <input name="name" required minLength={2} maxLength={60} placeholder="Ej: Adultos de la tarde" className={inputClass} />
          </label>
          <label className={labelClass}>
            ¿Cuántos entran? (opcional)
            <input name="capacity" type="number" inputMode="numeric" min={1} max={100} placeholder="Ej: 8" className={inputClass} />
          </label>
          <p className="text-xs text-slate-500">A los alumnos los sumás después de crearlo.</p>
        </Paso>
      )}

      <Paso n={3} t="¿Cuándo?">
        {tipo === "particular" && (
          <div className="grid grid-cols-2 gap-2">
            <Opcion on={!semanal} onClick={() => setSemanal(false)}>
              Solo un día
            </Opcion>
            <Opcion on={semanal} onClick={() => setSemanal(true)}>
              Todas las semanas
            </Opcion>
          </div>
        )}
        <label className={labelClass}>
          {repite ? "Empieza el" : "Día"}
          <input type="date" name="date" required value={date} onChange={(ev) => cambiarFecha(ev.target.value)} className={inputClass} />
        </label>
        {repite && (
          <div>
            <p className="text-sm font-medium text-slate-300">¿Qué días de la semana?</p>
            <div className="mt-1.5 grid grid-cols-7 gap-1">
              {DIAS.map(({ d, l }) => {
                const on = days.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setDays((ds) => (ds.includes(d) ? ds.filter((x) => x !== d) : [...ds, d]))}
                    className={[
                      "rounded-lg border py-2.5 text-sm font-medium",
                      on ? "border-brand-400/60 bg-brand-500/20 text-white" : "border-white/10 text-slate-300",
                    ].join(" ")}
                  >
                    {l}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <label className={labelClass}>
            Desde
            <input type="time" name="start" required step={900} value={start} onChange={(ev) => cambiarDesde(ev.target.value)} className={inputClass} />
          </label>
          <label className={labelClass}>
            Hasta
            <input type="time" name="end" required step={900} value={end} onChange={(ev) => setEnd(ev.target.value)} className={inputClass} />
          </label>
        </div>
      </Paso>

      <Paso n={4} t="¿Tenis o pádel? ¿En qué cancha?">
        <div className="grid grid-cols-2 gap-2">
          {(["TENIS", "PADEL"] as const).map((d) => (
            <Opcion key={d} on={deporte === d} onClick={() => elegirDeporte(d)}>
              <span className="text-base">
                <span aria-hidden>{SPORT[d].icon}</span> {SPORT[d].label}
              </span>
            </Opcion>
          ))}
        </div>
        {visibles.length > 0 ? (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {visibles.map((c) => (
              <Opcion key={c.id} on={courtId === c.id} onClick={() => setCourtId(c.id)}>
                <span aria-hidden>{SPORT[c.sport].icon}</span> {c.name}
              </Opcion>
            ))}
          </div>
        ) : (
          <p className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-sm text-amber-100">
            No tenés canchas de {SPORT[deporte].label.toLowerCase()} cargadas. Andá a{" "}
            <a href={`/club/${slug}/panel/canchas`} className="font-semibold underline">
              Canchas
            </a>
            , tocá &quot;Editar y horarios&quot; en la cancha y cambiá el deporte.
          </p>
        )}
      </Paso>

      <Paso n={5} t={tipo === "particular" ? "Precio y profe" : "Profe"}>
        {tipo === "particular" && (
          <label className={labelClass}>
            {repite ? "Precio de cada clase" : "Precio de la clase"}
            <MoneyInput key={sug.total ?? "x"} name="price" defaultValue={(sug.total ?? 0) / 100} />
            <span className="text-xs font-normal text-slate-500">
              {precios.p1 === null
                ? "Si cargás tus precios en la pestaña Precios, se completa solo."
                : n > 1 && sug.total !== null
                  ? `Cada uno: ${sug.porPersona.map((x) => fmt.format((x ?? 0) / 100)).join(" + ")}`
                  : "Calculado con tu lista de precios."}
            </span>
          </label>
        )}
        <label className={labelClass}>
          Profe (opcional)
          <input name="instructor" maxLength={60} list="profes" defaultValue={profes.length === 1 ? profes[0] : ""} className={inputClass} />
          <datalist id="profes">
            {profes.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
        </label>
      </Paso>
    </ActionForm>
  );
}
