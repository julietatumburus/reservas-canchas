import Link from "next/link";
import { requireClubAccess } from "@/lib/club";
import { prisma } from "@/lib/prisma";
import { formatCents, minutesToTime } from "@/lib/slots";
import { todayInTz, dayOfWeekOf, dateOnlyUtc } from "@/lib/availability";
import { activeByMonth, goesOn, monthLabel, monthOf, monthStart, shiftMonth } from "@/lib/clases";
import { ActionForm } from "@/components/ui/action-form";
import { GrupoFields } from "@/components/clases/grupo-fields";
import { HorariosInput } from "@/components/clases/horarios-input";
import { crearGrupo } from "./actions";

const DIAS = [
  { d: 1, label: "Lunes" },
  { d: 2, label: "Martes" },
  { d: 3, label: "Miércoles" },
  { d: 4, label: "Jueves" },
  { d: 5, label: "Viernes" },
  { d: 6, label: "Sábado" },
  { d: 0, label: "Domingo" },
];
const DIA_CORTO = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

export default async function ClasesPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { club } = await requireClubAccess(slug);
  const today = todayInTz(club.timezone);
  const todayD = dateOnlyUtc(today);
  const dow = dayOfWeekOf(today);
  const mes = monthOf(today);
  const base = `/club/${slug}/panel/clases`;

  const meses = Array.from({ length: 6 }, (_, i) => shiftMonth(mes, i - 5));
  const [courts, grupos, archivados, sesionesHoy, packsMes, activos] = await Promise.all([
    prisma.court.findMany({ where: { clubId: club.id, active: true }, orderBy: { createdAt: "asc" }, select: { id: true, name: true } }),
    prisma.classGroup.findMany({
      where: { clubId: club.id, active: true },
      orderBy: { name: "asc" },
      include: {
        schedules: {
          where: { OR: [{ validUntil: null }, { validUntil: { gte: todayD } }] },
          orderBy: [{ dayOfWeek: "asc" }, { startMinutes: "asc" }],
          include: { court: { select: { name: true } } },
        },
        members: { select: { days: true } },
      },
    }),
    prisma.classGroup.findMany({
      where: { clubId: club.id, active: false },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    prisma.classSession.findMany({
      where: { clubId: club.id, date: todayD },
      select: {
        groupId: true,
        startMinutes: true,
        attendance: { select: { status: true } },
      },
    }),
    prisma.studentPack.findMany({
      where: { clubId: club.id, month: monthStart(mes) },
      select: { priceCents: true, payments: { select: { amountCents: true } } },
    }),
    activeByMonth(club.id, meses),
  ]);

  // Clases de hoy.
  const hoy = grupos
    .flatMap((g) =>
      g.schedules
        .filter((s) => s.dayOfWeek === dow && s.validFrom <= todayD)
        .map((s) => {
          const ses = sesionesHoy.find((x) => x.groupId === g.id && x.startMinutes === s.startMinutes);
          return {
            g,
            s,
            esperados: g.members.filter((m) => goesOn(m.days, dow)).length,
            tomada: ses
              ? ses.attendance.filter((a) => a.status === "PRESENTE" || a.status === "RECUPERA").length
              : null,
          };
        }),
    )
    .sort((a, b) => a.s.startMinutes - b.s.startMinutes);

  // Ocupación semanal: cuántos van a cada turno.
  const semana = DIAS.map(({ d, label }) => ({
    d,
    label,
    turnos: grupos
      .flatMap((g) =>
        g.schedules
          .filter((s) => s.dayOfWeek === d)
          .map((s) => ({ g, s, n: g.members.filter((m) => goesOn(m.days, d)).length })),
      )
      .sort((a, b) => a.s.startMinutes - b.s.startMinutes),
  })).filter((x) => x.turnos.length > 0);

  const vendido = packsMes.reduce((s, p) => s + p.priceCents, 0);
  const cobrado = packsMes.reduce((s, p) => s + p.payments.reduce((t, x) => t + x.amountCents, 0), 0);

  const act = meses.map((m) => ({ m, n: activos.get(m)?.size ?? 0 }));
  const maxAct = Math.max(1, ...act.map((a) => a.n));
  const cur = activos.get(mes) ?? new Set<string>();
  const prev = activos.get(shiftMonth(mes, -1)) ?? new Set<string>();
  const nuevos = [...cur].filter((id) => !prev.has(id)).length;
  const bajas = [...prev].filter((id) => !cur.has(id)).length;

  return (
    <div className="space-y-8">
      {/* Clases de hoy */}
      <section>
        <h2 className="text-lg font-semibold text-white">Clases de hoy</h2>
        {hoy.length === 0 ? (
          <p className="mt-2 text-sm text-slate-400">Hoy no hay clases de grupos.</p>
        ) : (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {hoy.map(({ g, s, esperados, tomada }) => (
              <div key={s.id} className="rounded-2xl border border-white/8 bg-surface/50 p-4">
                <p className="font-semibold text-white">{g.name}</p>
                <p className="text-sm text-slate-400">
                  {minutesToTime(s.startMinutes)}–{minutesToTime(s.endMinutes)} · {s.court.name}
                  {g.instructor ? ` · ${g.instructor}` : ""}
                </p>
                <p className="mt-1 text-sm text-slate-300">
                  {tomada === null ? `${esperados} anotados` : `✓ Asistencia tomada · vinieron ${tomada}`}
                </p>
                <Link
                  href={`${base}/asistencia/${g.id}?fecha=${today}&hora=${minutesToTime(s.startMinutes)}`}
                  className="mt-3 inline-block rounded-lg bg-gradient-to-r from-brand-400 to-accent-400 px-4 py-2 text-sm font-semibold text-[#06121f]"
                >
                  {tomada === null ? "Tomar asistencia" : "Ver / corregir"}
                </Link>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Resumen del mes */}
      <section className="grid gap-3 sm:grid-cols-3">
        <Stat label={`Alumnos activos · ${monthLabel(mes)}`} value={String(cur.size)} sub={`${nuevos} nuevos · ${bajas} no volvieron`} />
        <Stat label="Packs del mes" value={formatCents(vendido)} sub={`${packsMes.length} vendidos`} />
        <Link href={`${base}/packs`} className="block">
          <Stat label="Falta cobrar" value={formatCents(Math.max(0, vendido - cobrado))} sub={`Cobrado ${formatCents(cobrado)} · ver packs →`} warn={vendido > cobrado} />
        </Link>
      </section>

      {/* Activos por mes */}
      <section>
        <h2 className="text-lg font-semibold text-white">Alumnos activos por mes</h2>
        <p className="text-xs text-slate-500">Con pack en el mes o que vinieron al menos a una clase.</p>
        <div className="mt-3 flex h-36 items-end gap-2 rounded-2xl border border-white/8 bg-surface/40 p-4">
          {act.map((a) => (
            <div key={a.m} className="flex flex-1 flex-col items-center gap-1">
              <span className="text-sm font-semibold text-white">{a.n}</span>
              <div
                className={`w-full max-w-12 rounded-t-md ${a.m === mes ? "bg-brand-400" : "bg-brand-400/35"}`}
                style={{ height: `${Math.max(4, (a.n / maxAct) * 72)}px` }}
              />
              <span className="text-[11px] text-slate-400">{monthLabel(a.m, true)}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Ocupación semanal */}
      <section>
        <h2 className="text-lg font-semibold text-white">Ocupación por turno</h2>
        <p className="text-xs text-slate-500">Cuántos alumnos van a cada horario (según los días que eligió cada uno).</p>
        {semana.length === 0 ? (
          <p className="mt-2 text-sm text-slate-400">Cargá horarios en los grupos para ver la ocupación.</p>
        ) : (
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {semana.map((dia) => (
              <div key={dia.d} className="rounded-2xl border border-white/8 bg-surface/40 p-4">
                <p className={`text-sm font-semibold ${dia.d === dow ? "text-brand-200" : "text-white"}`}>{dia.label}</p>
                <ul className="mt-2 space-y-1.5">
                  {dia.turnos.map(({ g, s, n }) => {
                    const cap = g.capacity;
                    const lleno = cap !== null && n >= cap;
                    const pct = cap ? Math.min(100, (n / cap) * 100) : 0;
                    return (
                      <li key={s.id}>
                        <Link href={`${base}/grupos/${g.id}`} className="block rounded-lg px-2 py-1.5 hover:bg-white/5">
                          <div className="flex items-center justify-between gap-2 text-sm">
                            <span className="truncate text-slate-200">
                              <span className="text-slate-400">{minutesToTime(s.startMinutes)}</span> {g.name}
                            </span>
                            <span className={`shrink-0 font-semibold ${lleno ? "text-amber-300" : "text-white"}`}>
                              {n}
                              {cap ? `/${cap}` : ""}
                            </span>
                          </div>
                          {cap && (
                            <div className="mt-1 h-1 rounded-full bg-white/10">
                              <div className={`h-1 rounded-full ${lleno ? "bg-amber-400" : "bg-brand-400"}`} style={{ width: `${pct}%` }} />
                            </div>
                          )}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Grupos */}
      <section>
        <h2 className="text-lg font-semibold text-white">Grupos</h2>
        <div className="mt-3 space-y-2">
          {grupos.length === 0 && (
            <p className="rounded-2xl border border-dashed border-white/10 bg-surface/30 px-5 py-6 text-center text-sm text-slate-400">
              Todavía no hay grupos. Creá el primero abajo (ej. &quot;Adultos 17:30&quot;).
            </p>
          )}
          {grupos.map((g) => (
            <Link
              key={g.id}
              href={`${base}/grupos/${g.id}`}
              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/8 bg-surface/50 px-4 py-3 hover:bg-white/[0.04]"
            >
              <div className="min-w-0">
                <p className="font-semibold text-white">{g.name}</p>
                <p className="truncate text-sm text-slate-400">
                  {g.schedules.length === 0
                    ? "Sin horarios"
                    : g.schedules.map((s) => `${DIA_CORTO[s.dayOfWeek]} ${minutesToTime(s.startMinutes)}`).join(" · ")}
                  {g.instructor ? ` · ${g.instructor}` : ""}
                </p>
              </div>
              <span className="text-sm text-slate-300">
                {g.members.length} alumno{g.members.length === 1 ? "" : "s"}
                {g.capacity ? ` · cupo ${g.capacity}` : ""} →
              </span>
            </Link>
          ))}
        </div>

        <details className="mt-4 rounded-2xl border border-white/8 bg-surface/30 p-4">
          <summary className="cursor-pointer text-sm font-semibold text-brand-200">+ Nuevo grupo</summary>
          <ActionForm action={crearGrupo} submitLabel="Crear grupo" className="mt-4 grid gap-3 sm:grid-cols-2" footerClass="sm:col-span-2">
            <input type="hidden" name="slug" value={slug} />
            <GrupoFields />
            {courts.length > 0 && (
              <div className="sm:col-span-2">
                <p className="mb-2 text-xs font-medium text-slate-400">
                  Horarios: tocá los días (ej. Lun y Mié) y poné desde–hasta. Si otro día es a otra hora, agregá otro horario.
                </p>
                <HorariosInput courts={courts} />
              </div>
            )}
          </ActionForm>
        </details>

        {archivados.length > 0 && (
          <p className="mt-3 text-sm text-slate-500">
            Archivados:{" "}
            {archivados.map((g, i) => (
              <span key={g.id}>
                {i > 0 && " · "}
                <Link href={`${base}/grupos/${g.id}`} className="hover:text-white hover:underline">
                  {g.name}
                </Link>
              </span>
            ))}
          </p>
        )}
      </section>

    </div>
  );
}

function Stat({ label, value, sub, warn }: { label: string; value: string; sub?: string; warn?: boolean }) {
  return (
    <div className="h-full rounded-2xl border border-white/8 bg-surface/50 p-4">
      <p className="text-xs text-slate-400">{label}</p>
      <p className={`mt-1 text-xl font-bold ${warn ? "text-amber-300" : "text-white"}`}>{value}</p>
      {sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}
    </div>
  );
}
