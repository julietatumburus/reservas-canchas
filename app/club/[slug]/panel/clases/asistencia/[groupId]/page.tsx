import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireClubAccess } from "@/lib/club";
import { prisma } from "@/lib/prisma";
import { minutesToTime, timeToMinutes } from "@/lib/slots";
import { todayInTz, dateOnlyUtc, isValidDateStr, dayOfWeekOf } from "@/lib/availability";
import { goesOn, horariosDelDia, monthLabel, monthOf, monthStart } from "@/lib/clases";
import { AsistenciaForm, type AlumnoAsistencia } from "@/components/clases/asistencia-form";
import { ConfirmForm } from "@/components/ui/confirm-form";
import { SubmitButton } from "@/components/ui/submit-button";
import { buscarPersonas } from "../../../actions";
import { borrarClase, guardarAsistencia } from "../../actions";

const fmtDia = (d: string) => {
  const s = new Intl.DateTimeFormat("es-AR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(
    dateOnlyUtc(d),
  );
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export default async function AsistenciaPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; groupId: string }>;
  searchParams: Promise<{ fecha?: string; hora?: string; ok?: string }>;
}) {
  const { slug, groupId } = await params;
  const sp = await searchParams;
  const { club } = await requireClubAccess(slug);
  const today = todayInTz(club.timezone);
  const fecha = sp.fecha && isValidDateStr(sp.fecha) ? sp.fecha : today;
  const base = `/club/${slug}/panel/clases`;

  const g = await prisma.classGroup.findFirst({
    where: { id: groupId, clubId: club.id },
    include: {
      members: {
        include: { customer: { select: { id: true, name: true } } },
        orderBy: { customer: { name: "asc" } },
      },
    },
  });
  if (!g) notFound();

  const dow = dayOfWeekOf(fecha);
  const horarios = await horariosDelDia(club.id, g.id, fecha, dow);
  const horaMin = sp.hora ? timeToMinutes(sp.hora) : null;
  const sesionCargada = horaMin !== null
    ? await prisma.classSession.findFirst({
        where: { clubId: club.id, groupId: g.id, date: dateOnlyUtc(fecha), startMinutes: horaMin },
        include: { attendance: { include: { customer: { select: { id: true, name: true } } } } },
      })
    : null;
  // Sin hora (o una que no corresponde): elegir el primer horario del día.
  if (horaMin === null || (!horarios.some((h) => h.startMinutes === horaMin) && !sesionCargada)) {
    if (horarios.length > 0) {
      redirect(`${base}/asistencia/${g.id}?fecha=${fecha}&hora=${minutesToTime(horarios[0].startMinutes)}`);
    }
  }
  const futura = fecha > today;
  const sinClase = horaMin === null || (!horarios.some((h) => h.startMinutes === horaMin) && !sesionCargada);

  const header = (
    <div>
      <div className="flex items-center justify-between gap-2 text-sm">
        <Link href={`${base}?fecha=${fecha}`} className="text-slate-400 hover:text-white">
          ← Calendario
        </Link>
        <Link href={`${base}/grupos/${g.id}`} className="text-brand-200 hover:underline">
          Editar el grupo / alumnos
        </Link>
      </div>
      <h2 className="mt-2 text-xl font-bold text-white">{g.name}</h2>
      <form className="mt-3 flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-xs text-slate-400">
          Día
          <input
            type="date"
            name="fecha"
            defaultValue={fecha}
            max={today}
            className="rounded-xl border border-white/15 bg-surface px-3 py-2 text-sm text-white"
          />
        </label>
        <button className="rounded-xl border border-white/15 px-4 py-2 text-sm text-slate-200 hover:bg-white/5">Ir</button>
      </form>
      <p className="mt-3 text-sm text-slate-300">{fmtDia(fecha)}</p>
      {horarios.length > 1 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {horarios.map((h) => (
            <Link
              key={h.startMinutes}
              href={`?fecha=${fecha}&hora=${minutesToTime(h.startMinutes)}`}
              className={`rounded-full border px-3 py-1 text-sm ${h.startMinutes === horaMin ? "border-brand-400/40 bg-brand-500/15 text-brand-200" : "border-white/10 text-slate-300"}`}
            >
              {minutesToTime(h.startMinutes)}
            </Link>
          ))}
        </div>
      )}
    </div>
  );

  if (horaMin === null || sinClase || futura) {
    return (
      <div className="space-y-4">
        {header}
        <p className="rounded-2xl border border-dashed border-white/10 bg-surface/30 px-5 py-6 text-center text-sm text-slate-400">
          {futura ? "Esa clase todavía no pasó." : "Este grupo no tiene clase ese día. Elegí otra fecha."}
        </p>
      </div>
    );
  }

  const horario = horarios.find((h) => h.startMinutes === horaMin);
  const mes = monthOf(fecha);

  // Packs del mes de todos los involucrados (miembros + los que ya figuran).
  const ids = [
    ...new Set([...g.members.map((m) => m.customerId), ...(sesionCargada?.attendance.map((a) => a.customerId) ?? [])]),
  ];
  const packs = await prisma.studentPack.findMany({
    where: { clubId: club.id, month: monthStart(mes), customerId: { in: ids } },
    select: {
      customerId: true,
      name: true,
      classes: true,
      _count: { select: { attendance: { where: { debits: true } } } },
    },
  });
  const packTexto = (cid: string) => {
    const ps = packs.filter((p) => p.customerId === cid);
    if (ps.length === 0) return { pack: null, packExcedido: false };
    const libre = ps.some((p) => p.classes === null);
    const total = ps.reduce((s, p) => s + (p.classes ?? 0), 0);
    const usadas = ps.reduce((s, p) => s + p._count.attendance, 0);
    const nombre = ps.map((p) => p.name).join(" + ");
    return libre
      ? { pack: `${nombre} · ${usadas} clases en el mes`, packExcedido: false }
      : {
          pack: `${nombre} · usó ${usadas} de ${total}${usadas > total ? " (excedido)" : ` · le quedan ${total - usadas}`}`,
          packExcedido: usadas > total,
        };
  };

  const marcas = new Map(sesionCargada?.attendance.map((a) => [a.customerId, a]) ?? []);
  const alumnos: AlumnoAsistencia[] = [
    ...g.members.map((m) => {
      const a = marcas.get(m.customerId);
      return {
        customerId: m.customerId,
        name: m.customer.name,
        expected: goesOn(m.days, dow),
        guest: false,
        status: a?.status ?? null,
        debits: a?.debits ?? true,
        ...packTexto(m.customerId),
      };
    }),
    ...(sesionCargada?.attendance ?? [])
      .filter((a) => !g.members.some((m) => m.customerId === a.customerId))
      .map((a) => ({
        customerId: a.customerId,
        name: a.customer.name,
        expected: false,
        guest: true,
        status: a.status,
        debits: a.debits,
        ...packTexto(a.customerId),
      })),
  ];
  const formKey = `${fecha}-${horaMin}-${sp.ok ?? ""}-${alumnos.map((a) => `${a.status}${a.debits}${a.pack}`).join("|")}`;

  return (
    <div className="space-y-5">
      {header}
      <p className="text-sm text-slate-400">
        {minutesToTime(horaMin)}
        {horario ? `–${minutesToTime(horario.endMinutes)} · ${horario.court.name}` : ""} · se descuenta de los packs de{" "}
        {monthLabel(mes)}
      </p>
      <AsistenciaForm
        key={formKey}
        slug={slug}
        groupId={g.id}
        date={fecha}
        start={minutesToTime(horaMin)}
        alumnos={alumnos}
        action={guardarAsistencia}
        buscar={buscarPersonas}
        saved={Boolean(sp.ok)}
      />
      {sesionCargada && (
        <ConfirmForm
          action={borrarClase}
          message="¿Borrar la asistencia de esta clase? Las clases que se habían descontado vuelven a los packs."
        >
          <input type="hidden" name="slug" value={slug} />
          <input type="hidden" name="id" value={sesionCargada.id} />
          <SubmitButton pendingText="Borrando…" className="text-xs text-slate-500 hover:text-red-300">
            Borrar asistencia de esta clase
          </SubmitButton>
        </ConfirmForm>
      )}
    </div>
  );
}
