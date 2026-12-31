import Link from "next/link";
import { notFound } from "next/navigation";
import { requireClubAccess } from "@/lib/club";
import { prisma } from "@/lib/prisma";
import { minutesToTime } from "@/lib/slots";
import { todayInTz, dateOnlyUtc, shiftDate, dayOfWeekOf } from "@/lib/availability";
import { goesOn, isMonthStr, monthEnd, monthLabel, monthOf, monthStart, shiftMonth } from "@/lib/clases";
import { ActionForm } from "@/components/ui/action-form";
import { AddPanel, Card } from "@/components/ui/card";
import { ConfirmForm } from "@/components/ui/confirm-form";
import { SubmitButton } from "@/components/ui/submit-button";
import { PersonaPicker } from "@/components/panel/persona-picker";
import { GrupoFields, inputClass, labelClass } from "@/components/clases/grupo-fields";
import { HorariosInput } from "@/components/clases/horarios-input";
import { buscarPersonas } from "../../../actions";
import {
  agregarHorarioGrupo,
  agregarMiembro,
  archivarGrupo,
  editarDiasMiembro,
  editarGrupo,
  quitarHorarioGrupo,
  quitarMiembro,
} from "../../actions";

const DIA_CORTO = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const DIA_LARGO = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const ORDEN = [1, 2, 3, 4, 5, 6, 0];

const CELDA = {
  PRESENTE: { t: "✓", c: "bg-emerald-500/20 text-emerald-200", label: "vino" },
  RECUPERA: { t: "R", c: "bg-sky-500/20 text-sky-200", label: "recuperó" },
  AVISO: { t: "A", c: "bg-amber-500/20 text-amber-200", label: "avisó" },
  AUSENTE: { t: "✗", c: "bg-red-500/20 text-red-200", label: "faltó" },
} as const;

export default async function GrupoPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; id: string }>;
  searchParams: Promise<{ mes?: string; nuevo?: string }>;
}) {
  const { slug, id } = await params;
  const sp = await searchParams;
  const { club, role, isSuperadmin } = await requireClubAccess(slug);
  const esAdmin = isSuperadmin || role === "OWNER" || role === "ADMIN";
  const today = todayInTz(club.timezone);
  const todayD = dateOnlyUtc(today);
  const mes = sp.mes && isMonthStr(sp.mes) ? sp.mes : monthOf(today);
  const base = `/club/${slug}/panel/clases`;

  const g = await prisma.classGroup.findFirst({
    where: { id, clubId: club.id },
    include: {
      schedules: { include: { court: { select: { name: true } } }, orderBy: [{ dayOfWeek: "asc" }, { startMinutes: "asc" }] },
      members: {
        include: { customer: { select: { id: true, name: true, phone: true } } },
        orderBy: { customer: { name: "asc" } },
      },
    },
  });
  if (!g) notFound();

  const [courts, sesiones, packs] = await Promise.all([
    prisma.court.findMany({ where: { clubId: club.id, active: true }, orderBy: { createdAt: "asc" }, select: { id: true, name: true } }),
    prisma.classSession.findMany({
      where: { clubId: club.id, groupId: g.id, date: { gte: monthStart(mes), lte: monthEnd(mes) } },
      include: { attendance: { include: { customer: { select: { id: true, name: true } } } } },
    }),
    prisma.studentPack.findMany({
      where: { clubId: club.id, month: monthStart(mes), customerId: { in: g.members.map((m) => m.customerId) } },
      select: {
        customerId: true,
        classes: true,
        priceCents: true,
        payments: { select: { amountCents: true } },
        _count: { select: { attendance: { where: { debits: true } } } },
      },
    }),
  ]);

  const vigentes = g.schedules
    .filter((s) => !s.validUntil || s.validUntil >= todayD)
    .sort((a, b) => ORDEN.indexOf(a.dayOfWeek) - ORDEN.indexOf(b.dayOfWeek) || a.startMinutes - b.startMinutes);
  const diasGrupo = [...new Set(vigentes.map((s) => s.dayOfWeek))].sort((a, b) => ORDEN.indexOf(a) - ORDEN.indexOf(b));

  // Columnas de la planilla: cada clase programada del mes (hasta hoy) + las cargadas.
  const cols = new Map<string, { date: string; start: number }>();
  const ultimo = monthEnd(mes).toISOString().slice(0, 10);
  for (let d = `${mes}-01`; d <= ultimo && d <= today; d = shiftDate(d, 1)) {
    const dd = dateOnlyUtc(d);
    const dow = dayOfWeekOf(d);
    for (const s of g.schedules) {
      if (s.dayOfWeek === dow && s.validFrom <= dd && (!s.validUntil || s.validUntil >= dd)) {
        cols.set(`${d}|${s.startMinutes}`, { date: d, start: s.startMinutes });
      }
    }
  }
  for (const s of sesiones) {
    const d = s.date.toISOString().slice(0, 10);
    cols.set(`${d}|${s.startMinutes ?? 0}`, { date: d, start: s.startMinutes ?? 0 });
  }
  const columnas = [...cols.values()].sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start)).map((c) => ({
    ...c,
    ses: sesiones.find((s) => s.date.toISOString().slice(0, 10) === c.date && (s.startMinutes ?? 0) === c.start) ?? null,
  }));
  const invitados = new Map<string, string>();
  for (const s of sesiones)
    for (const a of s.attendance)
      if (!g.members.some((m) => m.customerId === a.customerId)) invitados.set(a.customerId, a.customer.name);
  const filas = [
    ...g.members.map((m) => ({ id: m.customerId, name: m.customer.name, guest: false })),
    ...[...invitados].map(([id, name]) => ({ id, name, guest: true })),
  ];

  const packDe = (cid: string) => {
    const ps = packs.filter((p) => p.customerId === cid);
    if (ps.length === 0) return null;
    const libre = ps.some((p) => p.classes === null);
    const total = ps.reduce((s, p) => s + (p.classes ?? 0), 0);
    const usadas = ps.reduce((s, p) => s + p._count.attendance, 0);
    const saldo = ps.reduce((s, p) => s + Math.max(0, p.priceCents - p.payments.reduce((t, x) => t + x.amountCents, 0)), 0);
    return { texto: libre ? `Libre · ${usadas} usadas` : `${usadas}/${total} clases`, excedido: !libre && usadas > total, debe: saldo > 0 };
  };

  const dowHoy = dayOfWeekOf(today);
  const claseHoy = g.active ? vigentes.find((s) => s.dayOfWeek === dowHoy && s.validFrom <= todayD) : undefined;

  return (
    <div className="space-y-4">
      {sp.nuevo && (
        <p className="rounded-2xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-100">
          ✓ Grupo creado y anotado en el calendario. Ahora sumá a los alumnos abajo, en <b>Alumnos</b>.
        </p>
      )}
      <div>
        <Link href={`${base}/grupos`} className="text-sm text-slate-400 hover:text-white">
          ← Grupos
        </Link>
        <h2 className="mt-2 text-xl font-bold text-white">
          {g.name}
          {!g.active && <span className="ml-2 rounded bg-white/10 px-2 py-0.5 align-middle text-xs text-slate-300">archivado</span>}
        </h2>
        <p className="text-sm text-slate-400">
          {g.members.length} alumno{g.members.length === 1 ? "" : "s"}
          {g.capacity ? ` · cupo ${g.capacity} por clase` : ""}
          {g.instructor ? ` · profe ${g.instructor}` : ""}
        </p>
        {claseHoy && (
          <Link
            href={`${base}/asistencia/${g.id}?fecha=${today}&hora=${minutesToTime(claseHoy.startMinutes)}`}
            className="mt-3 block rounded-xl bg-gradient-to-r from-brand-400 to-accent-400 px-4 py-3 text-center text-sm font-semibold text-[#06121f] sm:inline-block"
          >
            Tomar asistencia de hoy · {minutesToTime(claseHoy.startMinutes)}
          </Link>
        )}
      </div>

      {/* Horarios */}
      <Card
        title="Horarios"
        count={vigentes.length}
        hint={vigentes.length ? vigentes.map((s) => `${DIA_CORTO[s.dayOfWeek]} ${minutesToTime(s.startMinutes)}`).join(" · ") : "Ocupan la cancha en la agenda todas las semanas"}
        defaultOpen={vigentes.length === 0}
      >
        <ul className="space-y-2">
          {vigentes.length === 0 && <li className="text-sm text-slate-400">Sin horarios todavía.</li>}
          {vigentes.map((s) => {
            const n = g.members.filter((m) => goesOn(m.days, s.dayOfWeek)).length;
            return (
              <li key={s.id} className="flex items-center justify-between gap-3 rounded-xl border border-white/8 bg-white/[0.02] px-3 py-2.5">
                <span className="min-w-0">
                  <span className="block font-semibold text-white">
                    {DIA_LARGO[s.dayOfWeek]} {minutesToTime(s.startMinutes)}–{minutesToTime(s.endMinutes)}
                  </span>
                  <span className="block text-xs text-slate-400">
                    {s.court.name} ·{" "}
                    <span className={g.capacity && n >= g.capacity ? "text-amber-300" : ""}>
                      {n}
                      {g.capacity ? `/${g.capacity}` : ""} alumnos
                    </span>
                    {s.validFrom > todayD && ` · desde ${s.validFrom.toISOString().slice(0, 10)}`}
                  </span>
                </span>
                {g.active && (
                  <ConfirmForm action={quitarHorarioGrupo} message="¿Quitar este horario? Libera la cancha desde hoy; la asistencia ya tomada queda.">
                    <input type="hidden" name="slug" value={slug} />
                    <input type="hidden" name="groupId" value={g.id} />
                    <input type="hidden" name="id" value={s.id} />
                    <SubmitButton pendingText="Quitando…" className="shrink-0 rounded-lg px-2 py-2 text-xs text-slate-400 hover:text-red-300">
                      Quitar
                    </SubmitButton>
                  </ConfirmForm>
                )}
              </li>
            );
          })}
        </ul>
        {g.active && courts.length === 0 && (
          <p className="mt-3 text-sm text-amber-300">
            Para cargar horarios primero creá canchas en{" "}
            <Link href={`/club/${slug}/panel/canchas`} className="underline">
              Canchas
            </Link>
            .
          </p>
        )}
        {g.active && courts.length > 0 && (
          <div className="mt-3">
            <AddPanel label="Agregar días u horarios" defaultOpen={vigentes.length === 0}>
              <ActionForm action={agregarHorarioGrupo} submitLabel="Guardar horarios" reset okText="✓ Horarios agregados." className="space-y-3">
                <input type="hidden" name="slug" value={slug} />
                <input type="hidden" name="groupId" value={g.id} />
                <HorariosInput courts={courts} required />
              </ActionForm>
            </AddPanel>
          </div>
        )}
      </Card>

      {/* Alumnos */}
      <Card title="Alumnos" count={g.members.length} hint={`Pack de ${monthLabel(mes)} de cada uno`} defaultOpen>
        <ul className="space-y-2">
          {g.members.length === 0 && <li className="text-sm text-slate-400">Todavía no hay alumnos.</li>}
          {g.members.map((m) => {
            const p = packDe(m.customerId);
            return (
              <li key={m.id} className="rounded-xl border border-white/8 bg-white/[0.02] px-3 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <Link href={`/club/${slug}/panel/clientes/${m.customerId}`} className="font-medium text-white hover:underline">
                      {m.customer.name}
                    </Link>
                    <p className={`text-xs ${p ? (p.excedido ? "text-red-300" : "text-slate-400") : "text-amber-300"}`}>
                      {p ? `${p.texto}${p.debe ? " · debe plata" : ""}` : "Sin pack este mes"}
                      {diasGrupo.length > 1 && (
                        <span className="text-slate-500"> · {m.days.length ? m.days.map((d) => DIA_CORTO[d]).join(", ") : "todos los días"}</span>
                      )}
                    </p>
                  </div>
                  <ConfirmForm action={quitarMiembro} message={`¿Sacar a ${m.customer.name} del grupo? Su asistencia y packs quedan guardados.`}>
                    <input type="hidden" name="slug" value={slug} />
                    <input type="hidden" name="id" value={m.id} />
                    <SubmitButton pendingText="…" className="rounded-lg px-2 py-1 text-xs text-slate-400 hover:text-red-300">
                      Sacar
                    </SubmitButton>
                  </ConfirmForm>
                </div>
                {diasGrupo.length > 1 && (
                  <details className="mt-1">
                  <summary className="cursor-pointer text-xs text-brand-200">Cambiar días</summary>
                  <form action={editarDiasMiembro} className="mt-2 flex flex-wrap items-center gap-2">
                    <input type="hidden" name="slug" value={slug} />
                    <input type="hidden" name="id" value={m.id} />
                    {diasGrupo.map((d) => (
                      <label key={d} className="flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-sm text-slate-200">
                        <input type="checkbox" name="days" value={d} defaultChecked={m.days.includes(d)} className="h-4 w-4 accent-brand-400" />
                        {DIA_CORTO[d]}
                      </label>
                    ))}
                    <SubmitButton pendingText="…" className="rounded-lg bg-brand-500/20 px-3 py-2 text-sm font-medium text-brand-100 hover:bg-brand-500/30">
                      Guardar
                    </SubmitButton>
                  </form>
                  </details>
                )}
              </li>
            );
          })}
        </ul>

        <div className="mt-3">
        <AddPanel label="Sumar alumno al grupo" defaultOpen={g.members.length === 0}>
        <ActionForm
          action={agregarMiembro}
          submitLabel="Sumar al grupo"
          reset
          okText="✓ Agregado."
          className="grid gap-3 sm:grid-cols-2"
          footerClass="sm:col-span-2"
        >
          <input type="hidden" name="slug" value={slug} />
          <input type="hidden" name="groupId" value={g.id} />
          <div className="sm:col-span-2">
            <PersonaPicker slug={slug} search={buscarPersonas} label="Nombre del alumno" inputClass={inputClass} labelClass={labelClass} />
          </div>
          {diasGrupo.length > 1 && (
            <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
              <span className="w-full text-xs text-slate-400">¿Qué días viene? (si no tocás ninguno, todos)</span>
              {diasGrupo.map((d) => (
                <label key={d} className="flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-sm text-slate-200">
                  <input type="checkbox" name="days" value={d} className="h-4 w-4 accent-brand-400" />
                  {DIA_CORTO[d]}
                </label>
              ))}
            </div>
          )}
        </ActionForm>
        </AddPanel>
        </div>
      </Card>

      {/* Planilla del mes */}
      <Card title={`Asistencia de ${monthLabel(mes)}`} hint="Tocá una fecha para tomar o corregir la asistencia" defaultOpen={Boolean(sp.mes)}>
        <div className="flex items-center justify-end gap-2">
          <div className="flex gap-2 text-sm">
            <Link href={`?mes=${shiftMonth(mes, -1)}`} className="rounded-lg border border-white/10 px-3 py-1 text-slate-300 hover:bg-white/5">
              ←
            </Link>
            <Link href={`?mes=${shiftMonth(mes, 1)}`} className="rounded-lg border border-white/10 px-3 py-1 text-slate-300 hover:bg-white/5">
              →
            </Link>
          </div>
        </div>
        {columnas.length === 0 ? (
          <p className="mt-2 text-sm text-slate-400">No hay clases en este mes.</p>
        ) : (
          <div className="mt-3 overflow-x-auto rounded-2xl border border-white/8">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="bg-white/[0.03] text-xs text-slate-400">
                  <th className="sticky left-0 bg-bg-soft px-3 py-2 text-left font-medium">Alumno</th>
                  {columnas.map((c) => (
                    <th key={c.date + c.start} className="px-1 py-2 text-center font-medium">
                      <Link
                        href={`${base}/asistencia/${g.id}?fecha=${c.date}&hora=${minutesToTime(c.start)}`}
                        className={`block rounded px-1.5 py-0.5 hover:bg-white/10 ${c.ses ? "text-slate-200" : "text-brand-200"}`}
                        title={c.ses ? "Ver / corregir" : "Tomar asistencia"}
                      >
                        {DIA_CORTO[dayOfWeekOf(c.date)]}
                        <br />
                        {c.date.slice(8)}
                        {!c.ses && <span className="block text-[10px]">tomar</span>}
                      </Link>
                    </th>
                  ))}
                  <th className="px-2 py-2 text-center font-medium">Vino</th>
                </tr>
              </thead>
              <tbody>
                {filas.map((f) => {
                  let vino = 0;
                  return (
                    <tr key={f.id} className="border-t border-white/5">
                      <td className="sticky left-0 max-w-40 truncate bg-bg-soft px-3 py-1.5 text-slate-200">
                        {f.name}
                        {f.guest && <span className="ml-1 text-[10px] text-sky-300">(recupera)</span>}
                      </td>
                      {columnas.map((c) => {
                        const a = c.ses?.attendance.find((x) => x.customerId === f.id);
                        if (a && (a.status === "PRESENTE" || a.status === "RECUPERA")) vino++;
                        const cel = a ? CELDA[a.status] : null;
                        return (
                          <td key={c.date + c.start} className="px-1 py-1.5 text-center">
                            {cel ? (
                              <span
                                title={`${cel.label}${a!.debits ? " · descontó" : " · no descontó"}`}
                                className={`inline-flex h-6 w-6 items-center justify-center rounded text-xs font-bold ${cel.c} ${a!.debits ? "" : "opacity-60 ring-1 ring-white/20"}`}
                              >
                                {cel.t}
                              </span>
                            ) : (
                              <span className="text-slate-700">·</span>
                            )}
                          </td>
                        );
                      })}
                      <td className="px-2 py-1.5 text-center font-semibold text-white">{vino}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-2 text-xs text-slate-500">✓ vino · A avisó · ✗ faltó · R recuperó · con borde = no descontó del pack</p>
      </Card>

      {/* Datos del grupo */}
      <Card title="Datos del grupo" hint="Nombre, profe, cupo">
          <ActionForm action={editarGrupo} submitLabel="Guardar" className="grid gap-3 sm:grid-cols-2" footerClass="sm:col-span-2">
            <input type="hidden" name="slug" value={slug} />
            <input type="hidden" name="id" value={g.id} />
            <GrupoFields g={g} />
          </ActionForm>
        {esAdmin && (
          <ConfirmForm
            action={archivarGrupo}
            message={
              g.active
                ? "¿Archivar este grupo? Deja de ocupar la cancha desde hoy. La asistencia y los packs quedan guardados."
                : "¿Reactivar este grupo? Después volvé a cargar sus horarios."
            }
            className="mt-4 border-t border-white/5 pt-3"
          >
            <input type="hidden" name="slug" value={slug} />
            <input type="hidden" name="id" value={g.id} />
            <SubmitButton pendingText="…" className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-300 hover:bg-white/5">
              {g.active ? "Archivar grupo" : "Reactivar grupo"}
            </SubmitButton>
          </ConfirmForm>
        )}
      </Card>
    </div>
  );
}
