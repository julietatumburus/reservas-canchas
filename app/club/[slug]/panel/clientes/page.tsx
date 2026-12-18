import Link from "next/link";
import { requireClubAccess } from "@/lib/club";
import { prisma } from "@/lib/prisma";
import { formatCents } from "@/lib/slots";
import { digits } from "@/lib/customers";
import { crearPersona } from "../actions";
import { PersonaForm } from "@/components/panel/persona-form";

const fmtFecha = (d: Date, tz: string) =>
  new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "2-digit", year: "2-digit", timeZone: tz }).format(d);

const FILTROS = [
  { v: "", label: "Todos" },
  { v: "alumnos", label: "Alumnos" },
  { v: "jugadores", label: "Jugadores" },
] as const;

export default async function AlumnosJugadoresPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ q?: string; tipo?: string }>;
}) {
  const { slug } = await params;
  const { club } = await requireClubAccess(slug);
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 60);
  const tipo = sp.tipo === "alumnos" ? "ALUMNO" : sp.tipo === "jugadores" ? "JUGADOR" : null;
  const d = digits(q);

  const where = {
    clubId: club.id,
    // Jugadores = todos los que usan la app (incluye alumnos que también reservan).
    ...(tipo === "ALUMNO" ? { type: "ALUMNO" as const } : tipo === "JUGADOR" ? { userId: { not: null } } : {}),
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" as const } },
            { email: { contains: q, mode: "insensitive" as const } },
            ...(d && d.length >= 3 ? [{ phoneDigits: { contains: d } }] : []),
          ],
        }
      : {}),
  };

  const [personas, totales] = await Promise.all([
    prisma.customer.findMany({
      where,
      orderBy: { name: "asc" },
      take: 300,
      select: { id: true, name: true, phone: true, type: true, userId: true, _count: { select: { recurring: true } } },
    }),
    prisma.customer.groupBy({ by: ["type"], where: { clubId: club.id }, _count: true }),
  ]);
  const usanApp = await prisma.customer.count({ where: { clubId: club.id, userId: { not: null } } });
  const stats = await prisma.booking.groupBy({
    by: ["customerId"],
    where: {
      clubId: club.id,
      customerId: { in: personas.map((p) => p.id) },
      status: { in: ["CONFIRMED", "COMPLETED"] },
    },
    _count: true,
    _sum: { priceCents: true },
    _max: { startTime: true },
  });
  const byId = new Map(stats.map((s) => [s.customerId, s]));
  const nAlumnos = totales.find((t) => t.type === "ALUMNO")?._count ?? 0;
  const nJugadores = usanApp;

  const href = (t: string) => {
    const u = new URLSearchParams();
    if (q) u.set("q", q);
    if (t) u.set("tipo", t);
    const s = u.toString();
    return `/club/${slug}/panel/clientes${s ? `?${s}` : ""}`;
  };

  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight text-white">Alumnos y jugadores</h1>
      <p className="mt-1 text-sm text-slate-400">
        <b className="text-slate-200">Alumnos</b>: los que cargás vos (clases, turnos fijos, reservas a mano).{" "}
        <b className="text-slate-200">Jugadores</b>: los que tienen cuenta y reservan desde la app (se suman solos). Si un alumno se registra con el mismo email o nombre, queda una sola ficha con las dos etiquetas.
      </p>

      <div className="mt-5 grid grid-cols-2 gap-3 sm:max-w-md">
        <div className="rounded-2xl border border-white/8 bg-surface/50 p-4">
          <p className="text-2xl font-bold text-white">{nAlumnos}</p>
          <p className="text-xs text-slate-400">Alumnos</p>
        </div>
        <div className="rounded-2xl border border-white/8 bg-surface/50 p-4">
          <p className="text-2xl font-bold text-white">{nJugadores}</p>
          <p className="text-xs text-slate-400">Jugadores</p>
        </div>
      </div>

      <details className="group mt-5 rounded-2xl border border-brand-400/20 bg-brand-500/5 p-4 open:pb-5">
        <summary className="cursor-pointer list-none text-sm font-semibold text-white">
          <span className="mr-1 inline-block transition-transform group-open:rotate-45">+</span> Nuevo alumno
        </summary>
        <div className="mt-4">
          <PersonaForm slug={slug} action={crearPersona} submitLabel="Agregar alumno" />
        </div>
      </details>

      <form className="mt-5 flex gap-2">
        {tipo && <input type="hidden" name="tipo" value={sp.tipo} />}
        <input
          name="q"
          defaultValue={q}
          placeholder="Buscar por nombre, teléfono o email"
          className="min-w-0 flex-1 rounded-xl border border-white/15 bg-surface px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-brand-400 focus:outline-none"
        />
        <button className="rounded-xl border border-white/15 px-4 py-2.5 text-sm text-slate-200 hover:bg-white/5">
          Buscar
        </button>
      </form>
      <div className="mt-3 flex gap-2">
        {FILTROS.map((f) => {
          const on = f.v === (tipo ? sp.tipo : "");
          return (
            <Link
              key={f.v}
              href={href(f.v)}
              className={[
                "rounded-full border px-3.5 py-1.5 text-sm",
                on ? "border-brand-400/50 bg-brand-500/20 text-white" : "border-white/10 text-slate-300 hover:bg-white/5",
              ].join(" ")}
            >
              {f.label}
            </Link>
          );
        })}
      </div>

      <div className="mt-4 space-y-2">
        {personas.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-white/10 bg-surface/30 px-5 py-8 text-center text-sm text-slate-400">
            {q ? "No encontramos a nadie con esa búsqueda." : "Todavía no hay nadie cargado."}
          </p>
        ) : (
          personas.map((p) => {
            const st = byId.get(p.id);
            const wa = digits(p.phone);
            return (
              <div
                key={p.id}
                className="flex items-center gap-3 rounded-2xl border border-white/8 bg-surface/50 px-4 py-3"
              >
                <Link href={`/club/${slug}/panel/clientes/${p.id}`} className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-medium text-white">
                    <span className="truncate">{p.name}</span>
                    {p.type === "ALUMNO" && (
                      <span className="rounded-md bg-violet-500/20 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-violet-200">
                        alumno
                      </span>
                    )}
                    {p.userId && (
                      <span className="rounded-md bg-brand-500/20 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-brand-200">
                        {p.type === "ALUMNO" ? "usa la app" : "jugador"}
                      </span>
                    )}
                    {p._count.recurring > 0 && (
                      <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-slate-300">
                        turno fijo
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-slate-400">
                    {p.phone ?? "sin teléfono"}
                    {st ? ` · ${st._count} reserva${st._count === 1 ? "" : "s"} · ${formatCents(st._sum.priceCents ?? 0)}` : ""}
                    {st?._max.startTime ? ` · última ${fmtFecha(st._max.startTime, club.timezone)}` : ""}
                  </p>
                </Link>
                {wa && (
                  <a
                    href={`https://wa.me/${wa}`}
                    target="_blank"
                    rel="noreferrer"
                    className="shrink-0 rounded-lg border border-white/15 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/5"
                  >
                    WhatsApp
                  </a>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
