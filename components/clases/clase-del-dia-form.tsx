"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MoneyInput } from "@/components/ui/money-input";
import { precioParticular, type PreciosClub } from "@/lib/clases-precios";

type Status = "PRESENTE" | "AVISO" | "AUSENTE";
export type AlumnoDia = {
  customerId: string;
  name: string;
  status: Status | null;
  discountPct: number | null;
  privatePriceCents: number | null;
};
type Persona = { id: string; name: string; phone: string | null; discountPct?: number | null; privatePriceCents?: number | null };

const OPC: { s: Status; label: string; on: string }[] = [
  { s: "PRESENTE", label: "Vino", on: "bg-emerald-500/20 text-emerald-200 border-emerald-400/40" },
  { s: "AVISO", label: "Avisó", on: "bg-amber-500/20 text-amber-200 border-amber-400/40" },
  { s: "AUSENTE", label: "Faltó", on: "bg-red-500/20 text-red-200 border-red-400/40" },
];
const fmt = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });

export function ClaseDelDiaForm({
  slug,
  recurringId,
  date,
  futura,
  minutes,
  normalCents,
  initialPriceCents,
  initialCancelled,
  initialNotes,
  alumnos,
  precios,
  action,
  buscar,
  crear,
}: {
  slug: string;
  recurringId: string;
  date: string;
  futura: boolean;
  minutes: number;
  normalCents: number;
  initialPriceCents: number | null;
  initialCancelled: boolean;
  initialNotes: string;
  alumnos: AlumnoDia[];
  precios: PreciosClub;
  action: (fd: FormData) => Promise<{ error?: string }>;
  buscar: (slug: string, q: string) => Promise<Persona[]>;
  crear: (slug: string, name: string) => Promise<{ id: string; name: string; phone: string | null } | { error: string }>;
}) {
  const router = useRouter();
  const [dictada, setDictada] = useState(!initialCancelled);
  const [rows, setRows] = useState(alumnos);
  const [price, setPrice] = useState((initialPriceCents ?? normalCents) / 100);
  const [priceKey, setPriceKey] = useState(0);
  const [notes, setNotes] = useState(initialNotes);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [pending, start] = useTransition();

  const vinieron = rows.filter((r) => r.status === "PRESENTE");
  const individual =
    vinieron.length === 1 ? precioParticular(precios, [vinieron[0]], minutes).total : null;
  const ponerPrecio = (cents: number) => {
    setPrice(cents / 100);
    setPriceKey((k) => k + 1);
    setOk(false);
  };
  const marcar = (id: string, s: Status) => {
    setOk(false);
    setRows((rs) => rs.map((r) => (r.customerId === id ? { ...r, status: r.status === s ? null : s } : r)));
  };

  function guardar() {
    setError(null);
    const form = document.getElementById("cdd-price") as HTMLFormElement | null;
    const precioActual = form ? new FormData(form).get("price") : String(price);
    const fd = new FormData();
    fd.set("slug", slug);
    fd.set("recurringId", recurringId);
    fd.set("date", date);
    fd.set("cancelled", dictada ? "0" : "1");
    fd.set("price", String(precioActual ?? ""));
    fd.set("notes", notes);
    fd.set(
      "rows",
      JSON.stringify(rows.filter((r) => r.status).map((r) => ({ customerId: r.customerId, status: r.status }))),
    );
    start(async () => {
      const res = await action(fd);
      if (res?.error) return setError(res.error);
      setOk(true);
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      {/* ¿Se dictó? */}
      <div className="grid grid-cols-2 gap-2 rounded-2xl border border-white/8 bg-surface/40 p-1.5">
        {[
          { v: true, t: "✓ Se dictó" },
          { v: false, t: "✕ No se dictó" },
        ].map((o) => (
          <button
            key={String(o.v)}
            type="button"
            onClick={() => {
              setDictada(o.v);
              setOk(false);
            }}
            className={[
              "rounded-xl py-3 text-sm font-semibold",
              dictada === o.v
                ? o.v
                  ? "bg-emerald-500/20 text-emerald-100"
                  : "bg-red-500/20 text-red-100"
                : "text-slate-300 hover:bg-white/5",
            ].join(" ")}
          >
            {o.t}
          </button>
        ))}
      </div>

      {!dictada ? (
        <p className="rounded-xl border border-red-400/20 bg-red-500/5 px-4 py-3 text-sm text-red-200">
          Ese día la cancha queda libre en la agenda y la clase no suma en la recaudación.
        </p>
      ) : (
        <>
          {/* Asistencia */}
          <section className="space-y-2">
            <p className="text-sm font-semibold text-white">¿Quién vino?</p>
            {futura && <p className="text-xs text-slate-500">La asistencia se marca el día de la clase.</p>}
            {rows.map((r) => (
              <div key={r.customerId} className="rounded-xl border border-white/8 bg-surface/50 p-3">
                <p className="text-base font-medium text-white">{r.name}</p>
                <div className="mt-2 grid grid-cols-3 gap-1.5">
                  {OPC.map((o) => (
                    <button
                      key={o.s}
                      type="button"
                      disabled={futura}
                      onClick={() => marcar(r.customerId, o.s)}
                      className={[
                        "rounded-lg border py-3 text-sm font-semibold disabled:opacity-40",
                        r.status === o.s ? o.on : "border-white/10 text-slate-300 hover:bg-white/5",
                      ].join(" ")}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            {!futura && (
              <AgregarAlumno
                slug={slug}
                buscar={buscar}
                crear={crear}
                onPick={(p) =>
                  setRows((rs) =>
                    rs.some((r) => r.customerId === p.id)
                      ? rs
                      : [
                          ...rs,
                          {
                            customerId: p.id,
                            name: p.name,
                            status: "PRESENTE",
                            discountPct: p.discountPct ?? null,
                            privatePriceCents: p.privatePriceCents ?? null,
                          },
                        ],
                  )
                }
              />
            )}
          </section>

          {/* Monto del día */}
          <section className="rounded-2xl border border-white/8 bg-surface/40 p-4">
            <p className="text-sm font-semibold text-white">Monto de este día</p>
            <form id="cdd-price" onSubmit={(e) => e.preventDefault()} className="mt-2">
              <MoneyInput key={priceKey} name="price" defaultValue={price} />
            </form>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => ponerPrecio(normalCents)}
                className="rounded-lg border border-white/15 px-3 py-2 text-xs text-slate-200 hover:bg-white/5"
              >
                Precio normal · {fmt.format(normalCents / 100)}
              </button>
              {individual !== null && individual !== normalCents && (
                <button
                  type="button"
                  onClick={() => ponerPrecio(individual)}
                  className="rounded-lg border border-brand-400/40 bg-brand-500/15 px-3 py-2 text-xs font-semibold text-brand-100"
                >
                  Vino 1 solo: cobrar como individual · {fmt.format(individual / 100)}
                </button>
              )}
            </div>
          </section>
        </>
      )}

      <label className="flex flex-col gap-1 text-xs font-medium text-slate-400">
        Nota (opcional)
        <input
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          maxLength={300}
          placeholder={dictada ? "Ej: vino solo Ana, se hizo particular" : "Ej: llovió / suspendida"}
          className="w-full rounded-xl border border-white/15 bg-surface px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-brand-400 focus:outline-none"
        />
      </label>

      <div className="sticky bottom-20 z-10 rounded-2xl border border-white/10 bg-bg-soft/95 p-3 backdrop-blur sm:bottom-4">
        <button
          type="button"
          onClick={guardar}
          disabled={pending}
          className="w-full rounded-xl bg-gradient-to-r from-brand-400 to-accent-400 py-3 text-base font-semibold text-[#06121f] disabled:opacity-60 sm:w-auto sm:px-8 sm:text-sm"
        >
          {pending ? "Guardando…" : "Guardar este día"}
        </button>
        {error && <p className="mt-2 text-sm text-red-300">{error}</p>}
        {ok && <p className="mt-2 text-sm text-emerald-300">✓ Guardado.</p>}
      </div>
    </div>
  );
}

function AgregarAlumno({
  slug,
  buscar,
  crear,
  onPick,
}: {
  slug: string;
  buscar: (slug: string, q: string) => Promise<Persona[]>;
  crear: (slug: string, name: string) => Promise<{ id: string; name: string; phone: string | null } | { error: string }>;
  onPick: (p: Persona) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [creando, setCreando] = useState(false);
  const [q, setQ] = useState("");
  const [res, setRes] = useState<Persona[]>([]);
  const req = useRef(0);
  useEffect(() => {
    const term = q.trim();
    const my = ++req.current;
    const t = setTimeout(async () => {
      if (term.length < 2) return my === req.current && setRes([]);
      try {
        const r = await buscar(slug, term);
        if (my === req.current) setRes(r);
      } catch {
        /* sin resultados */
      }
    }, 250);
    return () => clearTimeout(t);
  }, [q, slug, buscar]);

  if (!abierto) {
    return (
      <button type="button" onClick={() => setAbierto(true)} className="text-sm text-brand-200 hover:underline">
        + Vino otra persona
      </button>
    );
  }
  return (
    <div className="rounded-xl border border-white/8 bg-white/[0.02] p-3">
      <input
        autoFocus
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Buscá por nombre o teléfono"
        className="w-full rounded-xl border border-white/15 bg-surface px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-brand-400 focus:outline-none"
      />
      {res.length > 0 && (
        <ul className="mt-2 divide-y divide-white/5 rounded-xl border border-white/10">
          {res.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => {
                  onPick(p);
                  setQ("");
                  setAbierto(false);
                }}
                className="w-full px-3 py-2.5 text-left text-sm text-slate-200 hover:bg-white/5"
              >
                {p.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      {q.trim().length >= 2 && !res.some((p) => p.name.toLowerCase() === q.trim().toLowerCase()) && (
        <button
          type="button"
          disabled={creando}
          onClick={async () => {
            setCreando(true);
            const r = await crear(slug, q.trim());
            setCreando(false);
            if ("error" in r) return;
            onPick(r);
            setQ("");
            setAbierto(false);
          }}
          className="mt-2 w-full rounded-xl border border-brand-400/40 bg-brand-500/10 px-3 py-3 text-left text-sm font-medium text-brand-100 disabled:opacity-60"
        >
          {creando ? "Creando…" : `+ Es alguien nuevo: crear "${q.trim()}"`}
        </button>
      )}
    </div>
  );
}
