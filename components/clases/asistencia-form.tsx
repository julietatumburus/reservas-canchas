"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

type Status = "PRESENTE" | "AVISO" | "AUSENTE" | "RECUPERA";

export type AlumnoAsistencia = {
  customerId: string;
  name: string;
  /** Va ese día (según los días que eligió en el grupo). */
  expected: boolean;
  /** Es de otro grupo / no es del grupo: viene a recuperar. */
  guest: boolean;
  status: Status | null;
  debits: boolean;
  /** "Pack 8 · 3/8" o null si no tiene pack en el mes. */
  pack: string | null;
  packExcedido: boolean;
};

type Persona = { id: string; name: string; phone: string | null; type: "ALUMNO" | "JUGADOR" };

const OPCIONES: { s: Status; label: string; cls: string }[] = [
  { s: "PRESENTE", label: "Vino", cls: "bg-emerald-500/20 text-emerald-200 border-emerald-400/40" },
  { s: "AVISO", label: "Avisó", cls: "bg-amber-500/20 text-amber-200 border-amber-400/40" },
  { s: "AUSENTE", label: "Faltó", cls: "bg-red-500/20 text-red-200 border-red-400/40" },
];
const defaultDebits = (s: Status) => s !== "AVISO";

export function AsistenciaForm({
  slug,
  groupId,
  date,
  start,
  alumnos,
  action,
  buscar,
  saved = false,
}: {
  slug: string;
  groupId: string;
  date: string;
  start: string;
  alumnos: AlumnoAsistencia[];
  action: (fd: FormData) => Promise<{ error?: string; ok?: boolean }>;
  buscar: (slug: string, q: string) => Promise<Persona[]>;
  saved?: boolean;
}) {
  const router = useRouter();
  const [rows, setRows] = useState(alumnos);
  const [verOtros, setVerOtros] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(saved);
  const [pending, startT] = useTransition();

  const set = (id: string, patch: Partial<AlumnoAsistencia>) => {
    setOk(false);
    setRows((rs) => rs.map((r) => (r.customerId === id ? { ...r, ...patch } : r)));
  };
  const marcar = (id: string, s: Status) => {
    const r = rows.find((x) => x.customerId === id);
    if (r?.status === s) return set(id, { status: null });
    set(id, { status: s, debits: defaultDebits(s) });
  };

  const principales = rows.filter((r) => r.expected || r.guest || r.status);
  const otros = rows.filter((r) => !(r.expected || r.guest || r.status));
  const marcados = rows.filter((r) => r.status);
  const presentes = rows.filter((r) => r.status === "PRESENTE" || r.status === "RECUPERA").length;

  function todosVinieron() {
    setOk(false);
    setRows((rs) =>
      rs.map((r) => (r.expected && !r.status ? { ...r, status: "PRESENTE", debits: true } : r)),
    );
  }

  function guardar() {
    setError(null);
    const fd = new FormData();
    fd.set("slug", slug);
    fd.set("groupId", groupId);
    fd.set("date", date);
    fd.set("start", start);
    fd.set(
      "rows",
      JSON.stringify(marcados.map((r) => ({ customerId: r.customerId, status: r.status, debits: r.debits }))),
    );
    startT(async () => {
      const res = await action(fd);
      if (res?.error) return setError(res.error);
      // Recarga con los packs actualizados y deja el aviso de "guardada".
      router.replace(`?fecha=${date}&hora=${start}&ok=${Date.now()}`, { scroll: false });
    });
  }

  function agregarRecupera(p: Persona) {
    setOk(false);
    setRows((rs) => {
      if (rs.some((r) => r.customerId === p.id)) {
        return rs.map((r) => (r.customerId === p.id ? { ...r, status: r.guest ? "RECUPERA" : "PRESENTE", debits: true } : r));
      }
      return [
        ...rs,
        { customerId: p.id, name: p.name, expected: false, guest: true, status: "RECUPERA", debits: true, pack: null, packExcedido: false },
      ];
    });
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-400">
          <span className="font-semibold text-white">{presentes}</span> vinieron ·{" "}
          {marcados.length} de {principales.length} marcados
        </p>
        <button
          type="button"
          onClick={todosVinieron}
          className="rounded-lg border border-emerald-400/30 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/10"
        >
          Marcar que vinieron todos
        </button>
      </div>

      <ul className="mt-3 space-y-2">
        {principales.map((r) => (
          <Fila key={r.customerId} r={r} marcar={marcar} set={set} />
        ))}
        {principales.length === 0 && (
          <li className="rounded-xl border border-dashed border-white/10 px-4 py-6 text-center text-sm text-slate-400">
            Nadie del grupo va este día. Sumá alumnos en el grupo o agregá a alguien que recupera.
          </li>
        )}
      </ul>

      {otros.length > 0 && (
        <div className="mt-3">
          <button type="button" onClick={() => setVerOtros((v) => !v)} className="text-sm text-brand-200 hover:underline">
            {verOtros ? "Ocultar" : "Ver"} otros alumnos del grupo ({otros.length}) que no vienen este día
          </button>
          {verOtros && (
            <ul className="mt-2 space-y-2">
              {otros.map((r) => (
                <Fila key={r.customerId} r={r} marcar={marcar} set={set} />
              ))}
            </ul>
          )}
        </div>
      )}

      <Recupera slug={slug} buscar={buscar} onPick={agregarRecupera} />

      <div className="sticky bottom-20 z-10 mt-5 flex flex-wrap items-center gap-3 rounded-2xl border border-white/10 bg-bg-soft/95 p-3 backdrop-blur sm:bottom-4">
        <button
          type="button"
          onClick={guardar}
          disabled={pending}
          className="w-full rounded-xl bg-gradient-to-r from-brand-400 to-accent-400 px-6 py-3 text-base font-semibold text-[#06121f] disabled:opacity-60 sm:w-auto sm:py-2.5 sm:text-sm"
        >
          {pending ? "Guardando…" : "Guardar asistencia"}
        </button>
        {error && <p className="text-sm text-red-300">{error}</p>}
        {ok && <p className="text-sm text-emerald-300">✓ Asistencia guardada.</p>}
      </div>
    </div>
  );
}

function Fila({
  r,
  marcar,
  set,
}: {
  r: AlumnoAsistencia;
  marcar: (id: string, s: Status) => void;
  set: (id: string, p: Partial<AlumnoAsistencia>) => void;
}) {
  const opciones = r.guest
    ? [{ s: "RECUPERA" as Status, label: "Recupera", cls: "bg-sky-500/20 text-sky-200 border-sky-400/40" }]
    : OPCIONES;
  return (
    <li className={`rounded-xl border bg-surface/50 p-3 ${r.status ? "border-white/15" : "border-white/8"}`}>
      <div className="sm:flex sm:items-center sm:justify-between sm:gap-3">
        <div className="min-w-0">
          <p className="truncate text-base font-medium text-white">
            {r.name}
            {r.guest && (
              <span className="ml-2 rounded bg-sky-500/20 px-1.5 py-0.5 align-middle text-[10px] uppercase text-sky-200">
                recupera
              </span>
            )}
          </p>
          <p className={`text-xs ${r.pack ? (r.packExcedido ? "text-red-300" : "text-slate-400") : "text-amber-300"}`}>
            {r.pack ?? "Sin pack este mes"}
          </p>
        </div>
        <div className={`mt-2 grid gap-1.5 sm:mt-0 sm:flex ${r.guest ? "grid-cols-1" : "grid-cols-3"}`}>
          {opciones.map((o) => (
            <button
              key={o.s}
              type="button"
              onClick={() => marcar(r.customerId, o.s)}
              className={[
                "rounded-lg border px-3 py-3 text-sm font-semibold transition-colors sm:py-2",
                r.status === o.s ? o.cls : "border-white/10 text-slate-300 hover:bg-white/5",
              ].join(" ")}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>
      {r.status && (
        <label className="mt-2 flex items-center gap-2 py-1 text-sm text-slate-400">
          <input
            type="checkbox"
            checked={r.debits}
            onChange={(e) => set(r.customerId, { debits: e.target.checked })}
            className="h-5 w-5 accent-brand-400"
          />
          Descuenta del pack
          {r.status === "AVISO" && !r.debits && <span className="text-amber-300">· la puede recuperar en el mes</span>}
        </label>
      )}
    </li>
  );
}

function Recupera({
  slug,
  buscar,
  onPick,
}: {
  slug: string;
  buscar: (slug: string, q: string) => Promise<Persona[]>;
  onPick: (p: Persona) => void;
}) {
  const [q, setQ] = useState("");
  const [res, setRes] = useState<Persona[]>([]);
  const req = useRef(0);

  useEffect(() => {
    const term = q.trim();
    const my = ++req.current;
    if (term.length < 2) {
      const t = setTimeout(() => my === req.current && setRes([]), 0);
      return () => clearTimeout(t);
    }
    const t = setTimeout(async () => {
      try {
        const r = await buscar(slug, term);
        if (my === req.current) setRes(r);
      } catch {
        /* sin resultados */
      }
    }, 250);
    return () => clearTimeout(t);
  }, [q, slug, buscar]);

  return (
    <div className="mt-5 rounded-xl border border-white/8 bg-white/[0.02] p-3">
      <p className="text-sm font-medium text-white">¿Viene alguien a recuperar?</p>
      <p className="text-xs text-slate-400">Buscalo en la base: se le descuenta la clase de su pack del mes.</p>
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Nombre o teléfono"
        className="mt-2 w-full rounded-xl border border-white/15 bg-surface px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-brand-400 focus:outline-none"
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
                  setRes([]);
                }}
                className="flex w-full items-center justify-between px-3 py-2 text-left text-sm text-slate-200 hover:bg-white/5"
              >
                {p.name}
                <span className="text-xs text-slate-500">{p.phone ?? ""}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
