"use client";

import { useEffect, useRef, useState } from "react";

type Persona = {
  id: string;
  name: string;
  phone: string | null;
  type: "ALUMNO" | "JUGADOR";
  discountPct?: number | null;
  privatePriceCents?: number | null;
};

/**
 * Campos "Nombre" + "Teléfono" con buscador de la base de alumnos y jugadores.
 * Al elegir a alguien completa los dos y manda su id (customerId). Si se
 * escribe un nombre nuevo, el servidor lo da de alta como alumno.
 */
export function PersonaPicker({
  slug,
  search,
  label = "Alumno o jugador",
  nameField = "customerName",
  phoneField = "customerPhone",
  defaultName = "",
  defaultPhone = "",
  defaultId = "",
  inputClass,
  labelClass = "flex flex-col gap-1 text-xs text-slate-400",
  placeholder = "Buscá o escribí un nombre",
  showPhone = true,
  idField = "customerId",
  required = true,
  onSelect,
}: {
  slug: string;
  search: (slug: string, q: string) => Promise<Persona[]>;
  label?: string;
  nameField?: string;
  phoneField?: string;
  defaultName?: string;
  defaultPhone?: string;
  defaultId?: string;
  inputClass: string;
  labelClass?: string;
  placeholder?: string;
  showPhone?: boolean;
  idField?: string;
  required?: boolean;
  /** Se llama al elegir a alguien de la base (o con null al cambiar el nombre). */
  onSelect?: (p: Persona | null) => void;
}) {
  const [name, setName] = useState(defaultName);
  const [phone, setPhone] = useState(defaultPhone);
  const [id, setId] = useState(defaultId);
  const [results, setResults] = useState<Persona[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const reqId = useRef(0);
  const boxRef = useRef<HTMLDivElement>(null);

  // Buscar mientras escribe (con una pequeña espera).
  useEffect(() => {
    if (!open) return;
    const q = name.trim();
    const my = ++reqId.current;
    const t = setTimeout(async () => {
      try {
        const r = await search(slug, q);
        if (my === reqId.current) {
          setResults(r);
          setActive(0);
        }
      } catch {
        /* sin sugerencias */
      }
    }, 180);
    return () => clearTimeout(t);
  }, [name, open, search, slug]);

  // Cerrar al tocar afuera.
  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  function elegir(p: Persona) {
    setName(p.name);
    setPhone(p.phone ?? "");
    setId(p.id);
    setOpen(false);
    onSelect?.(p);
  }

  const exacto = results.some((r) => r.name.toLowerCase() === name.trim().toLowerCase());

  return (
    <>
      <input type="hidden" name={idField} value={id} />
      <div className={labelClass} ref={boxRef}>
        <label htmlFor={`pp-${nameField}`}>{label}</label>
        <div className="relative">
          <input
            id={`pp-${nameField}`}
            name={nameField}
            required={required}
            autoComplete="off"
            value={name}
            placeholder={placeholder}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setName(e.target.value);
              if (id) onSelect?.(null);
              setId(""); // al editar el nombre deja de ser la persona elegida
              setOpen(true);
            }}
            onKeyDown={(e) => {
              if (!open || results.length === 0) return;
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((a) => Math.min(a + 1, results.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((a) => Math.max(a - 1, 0));
              } else if (e.key === "Enter") {
                e.preventDefault();
                elegir(results[active]);
              } else if (e.key === "Escape") {
                setOpen(false);
              }
            }}
            className={inputClass + " w-full"}
          />
          {id && (
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-emerald-300">
              ✓
            </span>
          )}
          {open && (results.length > 0 || name.trim().length >= 2) && (
            <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-xl border border-white/10 bg-bg-soft p-1 shadow-2xl">
              {results.map((p, i) => (
                <button
                  key={p.id}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => elegir(p)}
                  className={[
                    "flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm",
                    i === active ? "bg-white/10 text-white" : "text-slate-200 hover:bg-white/5",
                  ].join(" ")}
                >
                  <span className="min-w-0 truncate">
                    {p.name}
                    {p.phone && <span className="ml-2 text-xs text-slate-500">{p.phone}</span>}
                  </span>
                  <span
                    className={[
                      "shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide",
                      p.type === "JUGADOR" ? "bg-brand-500/20 text-brand-200" : "bg-violet-500/20 text-violet-200",
                    ].join(" ")}
                  >
                    {p.type === "JUGADOR" ? "jugador" : "alumno"}
                  </span>
                </button>
              ))}
              {name.trim().length >= 2 && !exacto && (
                <p className="px-3 py-2 text-xs text-slate-400">
                  + <b className="text-slate-200">{name.trim()}</b> se agrega como alumno nuevo al guardar.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
      {showPhone && (
        <label className={labelClass}>
          Teléfono (opcional)
          <input
            name={phoneField}
            type="tel"
            inputMode="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="381 555 5555"
            className={inputClass}
          />
        </label>
      )}
    </>
  );
}
