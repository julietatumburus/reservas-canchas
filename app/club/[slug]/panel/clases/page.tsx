import Link from "next/link";
import { requireClubAccess } from "@/lib/club";
import { prisma } from "@/lib/prisma";
import { minutesToTime } from "@/lib/slots";
import { todayInTz, dateOnlyUtc, isValidDateStr, dayOfWeekOf, shiftDate } from "@/lib/availability";
import { clasesEntre, enCarriles, type ClaseItem } from "@/lib/agenda-clases";
import { SPORT, sportOf, parseSportParam, type Sport } from "@/lib/sports";
import { SportFilter } from "@/components/ui/sport-filter";

const PX_HORA = 64;
const DIAS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const TIPO: Record<ClaseItem["tipo"], string> = { grupo: "Grupo", fija: "Particular fija", suelta: "Particular" };
const ESTADO: Record<NonNullable<ClaseItem["estado"]>, { t: string; c: string }> = {
  tomada: { t: "✓ asistencia", c: "text-emerald-300" },
  editada: { t: "✎ monto cambiado", c: "text-amber-300" },
  cancelada: { t: "✕ no se dictó", c: "text-red-300" },
};
const fmtLargo = (d: string) => {
  const s = new Intl.DateTimeFormat("es-AR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(dateOnlyUtc(d));
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** Agenda de clases por horas: día (celular) o semana. */
export default async function ClasesCalendarioPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ fecha?: string; deporte?: string; vista?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { club } = await requireClubAccess(slug);
  const today = todayInTz(club.timezone);
  const fecha = sp.fecha && isValidDateStr(sp.fecha) ? sp.fecha : today;
  const semana = sp.vista === "semana";
  // Semana de lunes a domingo que contiene la fecha.
  const lunes = shiftDate(fecha, -((dayOfWeekOf(fecha) + 6) % 7));
  const dias = Array.from({ length: 7 }, (_, i) => shiftDate(lunes, i));

  const [porDia, courts, grupos] = await Promise.all([
    clasesEntre(club, slug, dias[0], dias[6]),
    prisma.court.findMany({ where: { clubId: club.id, active: true }, select: { sport: true } }),
    prisma.classGroup.findMany({ where: { clubId: club.id, active: true }, select: { sport: true } }),
  ]);
  const sports = [...new Set([...courts, ...grupos].map((x) => sportOf(x.sport)))] as Sport[];
  const deporte = parseSportParam(sp.deporte, sports);
  const filtra = (xs: ClaseItem[] = []) => (deporte ? xs.filter((x) => x.sport === deporte) : xs);

  const visibles = semana ? dias : [fecha];
  const todos = visibles.flatMap((d) => filtra(porDia.get(d)));
  const desde = Math.min(8 * 60, ...todos.map((x) => Math.floor(x.start / 60) * 60));
  const hasta = Math.max(22 * 60, ...todos.map((x) => Math.ceil(x.end / 60) * 60));
  const horas = Array.from({ length: (hasta - desde) / 60 }, (_, i) => desde + i * 60);

  const q = (over: Record<string, string | null>) => {
    const p = new URLSearchParams();
    const v = { fecha, deporte: deporte?.toLowerCase() ?? null, vista: semana ? "semana" : null, ...over };
    for (const [k, val] of Object.entries(v)) if (val) p.set(k, val);
    const s = p.toString();
    return s ? `?${s}` : "?";
  };

  const delDia = filtra(porDia.get(fecha));

  const base = `/club/${slug}/panel/clases`;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-[1fr_auto] gap-2">
        <Link
          href={`${base}/nueva?fecha=${fecha}`}
          className="rounded-2xl bg-gradient-to-r from-brand-400 to-accent-400 py-3.5 text-center text-base font-bold text-[#06121f] active:scale-[0.99]"
        >
          + Nueva clase
        </Link>
        <Link href={`${base}/grupos`} className="flex items-center gap-1.5 rounded-2xl border border-white/15 px-4 text-sm font-semibold text-white hover:bg-white/5">
          👥 Grupos
        </Link>
      </div>

      {/* Navegación de semana */}
      <div className="flex items-center justify-between gap-2">
        <Link href={q({ fecha: shiftDate(fecha, semana ? -7 : -1) })} className="rounded-xl border border-white/10 px-3 py-2 text-sm text-slate-300 hover:bg-white/5" aria-label="Anterior">
          ←
        </Link>
        <div className="text-center">
          <p className="text-base font-semibold text-white">{semana ? `Semana del ${Number(dias[0].slice(8))}/${Number(dias[0].slice(5, 7))}` : fmtLargo(fecha)}</p>
          {fecha !== today && (
            <Link href={q({ fecha: null })} className="text-xs text-brand-200 hover:underline">
              Ir a hoy
            </Link>
          )}
        </div>
        <Link href={q({ fecha: shiftDate(fecha, semana ? 7 : 1) })} className="rounded-xl border border-white/10 px-3 py-2 text-sm text-slate-300 hover:bg-white/5" aria-label="Siguiente">
          →
        </Link>
      </div>

      {/* Tira de días */}
      <div className="grid grid-cols-7 gap-1">
        {dias.map((d) => {
          const n = filtra(porDia.get(d)).length;
          const on = !semana && d === fecha;
          const sp2 = [...new Set(filtra(porDia.get(d)).map((x) => x.sport))];
          return (
            <Link
              key={d}
              href={q({ fecha: d, vista: null })}
              className={[
                "flex flex-col items-center rounded-xl border py-1.5 text-center",
                on ? "border-brand-400/50 bg-brand-500/20" : "border-white/8 hover:bg-white/5",
                d === today && !on ? "ring-1 ring-white/20" : "",
              ].join(" ")}
            >
              <span className="text-[11px] text-slate-400">{DIAS[dayOfWeekOf(d)]}</span>
              <span className="text-base font-semibold text-white">{Number(d.slice(8))}</span>
              <span className="mt-0.5 flex h-2 gap-0.5">
                {sp2.map((s) => (
                  <span key={s} className={`h-1.5 w-1.5 rounded-full ${SPORT[s].dot}`} />
                ))}
              </span>
              <span className="text-[10px] text-slate-500">{n ? `${n} clase${n === 1 ? "" : "s"}` : "—"}</span>
            </Link>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <SportFilter sports={sports} active={deporte} href={(s) => q({ deporte: s?.toLowerCase() ?? null })} />
        <div className="inline-flex rounded-xl border border-white/10 p-0.5 text-sm">
          <Link href={q({ vista: null })} className={`rounded-lg px-3 py-1.5 ${!semana ? "bg-white/10 text-white" : "text-slate-400"}`}>
            Día
          </Link>
          <Link href={q({ vista: "semana" })} className={`rounded-lg px-3 py-1.5 ${semana ? "bg-white/10 text-white" : "text-slate-400"}`}>
            Semana
          </Link>
        </div>
      </div>

      {!semana && delDia.length === 0 && (
        <p className="text-center text-sm text-slate-400">
          No hay clases {deporte ? `de ${SPORT[deporte].label.toLowerCase()} ` : ""}este día. Tocá una hora para crear una.
        </p>
      )}

      {/* Grilla por horas */}
      {(
        <div className="overflow-x-auto rounded-2xl border border-white/8 bg-surface/30">
          <div className={semana ? "min-w-[760px]" : ""}>
            {semana && (
              <div className="sticky top-0 z-10 flex border-b border-white/8 bg-bg-soft/95 text-center text-xs">
                <div className="w-12 shrink-0" />
                {dias.map((d) => (
                  <Link key={d} href={q({ fecha: d, vista: null })} className={`flex-1 py-2 ${d === today ? "text-brand-200" : "text-slate-300"} hover:bg-white/5`}>
                    {DIAS[dayOfWeekOf(d)]} {Number(d.slice(8))}
                  </Link>
                ))}
              </div>
            )}
            <div className="relative flex" style={{ height: ((hasta - desde) / 60) * PX_HORA }}>
              {/* Horas */}
              <div className="w-12 shrink-0">
                {horas.map((h) => (
                  <div key={h} className="pr-1.5 text-right text-[11px] text-slate-500" style={{ height: PX_HORA }}>
                    {minutesToTime(h)}
                  </div>
                ))}
              </div>
              {/* Líneas (en la vista día, cada hora libre se toca para crear una clase) */}
              <div className={`absolute inset-y-0 right-0 left-12 ${semana ? "pointer-events-none" : ""}`}>
                {horas.map((h) =>
                  semana ? (
                    <div key={h} className="border-t border-white/5" style={{ height: PX_HORA }} />
                  ) : (
                    <Link
                      key={h}
                      href={`${base}/nueva?fecha=${fecha}&hora=${minutesToTime(h)}`}
                      aria-label={`Crear clase a las ${minutesToTime(h)}`}
                      className="group/h flex items-center justify-center border-t border-white/5 hover:bg-white/[0.03]"
                      style={{ height: PX_HORA }}
                    >
                      <span className="text-xs text-slate-500 opacity-0 group-hover/h:opacity-100">+ clase a las {minutesToTime(h)}</span>
                    </Link>
                  ),
                )}
              </div>
              {visibles.map((d) => (
                <Columna key={d} items={filtra(porDia.get(d))} desde={desde} compacta={semana} ahora={d === today ? nowMinutes(club.timezone) : null} />
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
        {sports.map((s) => (
          <span key={s} className="inline-flex items-center gap-1.5">
            <span className={`h-2.5 w-2.5 rounded-sm ${SPORT[s].dot}`} /> {SPORT[s].label}
          </span>
        ))}
        <span>Tocá una clase para marcar quién vino. Tocá una hora libre para crear una clase.</span>
      </div>
    </div>
  );
}

function nowMinutes(tz: string) {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
  const [h, m] = p.split(":").map(Number);
  return h * 60 + m;
}

function Columna({ items, desde, compacta, ahora }: { items: ClaseItem[]; desde: number; compacta: boolean; ahora: number | null }) {
  const { items: conCarril, lanes } = enCarriles(items);
  const y = (min: number) => ((min - desde) / 60) * PX_HORA;
  return (
    <div className="pointer-events-none relative flex-1 border-l border-white/5">
      {ahora !== null && ahora >= desde && (
        <div className="pointer-events-none absolute right-0 left-0 z-10 border-t-2 border-red-400/70" style={{ top: y(ahora) }} />
      )}
      {conCarril.map((it) => {
        const alto = Math.max(y(it.end) - y(it.start), 22);
        const cancel = it.estado === "cancelada";
        return (
          <Link
            key={it.key}
            href={it.href}
            title={`${it.title} · ${minutesToTime(it.start)}–${minutesToTime(it.end)} · ${it.sub}`}
            className={[
              "pointer-events-auto absolute overflow-hidden rounded-lg border px-1.5 py-1 text-left hover:brightness-125",
              SPORT[it.sport].block,
              cancel ? "opacity-50" : "",
            ].join(" ")}
            style={{
              top: y(it.start) + 1,
              height: alto - 2,
              left: `calc(${(it.lane / lanes) * 100}% + 2px)`,
              width: `calc(${100 / lanes}% - 4px)`,
            }}
          >
            <p className={`truncate text-[12px] font-semibold leading-tight text-white ${cancel ? "line-through" : ""}`}>
              {!compacta && <span aria-hidden>{SPORT[it.sport].icon} </span>}
              {it.title}
            </p>
            <p className="truncate text-[11px] leading-tight text-slate-300">
              {minutesToTime(it.start)}–{minutesToTime(it.end)}
              {!compacta && ` · ${it.sub}`}
            </p>
            {!compacta && alto > 52 && (
              <p className="truncate text-[11px] leading-tight text-slate-400">
                {TIPO[it.tipo]}
                {it.estado && <span className={`ml-1 ${ESTADO[it.estado].c}`}>{ESTADO[it.estado].t}</span>}
              </p>
            )}
            {compacta && it.estado && alto > 40 && <p className={`truncate text-[10px] ${ESTADO[it.estado].c}`}>{ESTADO[it.estado].t}</p>}
          </Link>
        );
      })}
    </div>
  );
}
