import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireClubAccess } from "@/lib/club";
import { prisma } from "@/lib/prisma";
import { formatCents, minutesToTime } from "@/lib/slots";
import { todayInTz, dateOnlyUtc, isValidDateStr, dayOfWeekOf, shiftDate } from "@/lib/availability";
import { sportOf } from "@/lib/sports";
import { SportBadge } from "@/components/ui/sport-filter";
import { ConfirmForm } from "@/components/ui/confirm-form";
import { SubmitButton } from "@/components/ui/submit-button";
import { ClaseDelDiaForm, type AlumnoDia } from "@/components/clases/clase-del-dia-form";
import { buscarPersonas } from "../../../actions";
import { guardarClaseDelDia, restaurarClaseDelDia, crearAlumnoRapido, agregarAlumnoFijo, quitarAlumnoFijo } from "../../actions";
import { Card } from "@/components/ui/card";
import { ActionForm } from "@/components/ui/action-form";
import { PersonaPicker } from "@/components/panel/persona-picker";

const fmtDia = (d: string) => {
  const s = new Intl.DateTimeFormat("es-AR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(dateOnlyUtc(d));
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** Un día puntual de una clase fija (particular semanal). */
export default async function ClaseDelDiaPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; id: string }>;
  searchParams: Promise<{ fecha?: string; r?: string }>;
}) {
  const { slug, id } = await params;
  const sp = await searchParams;
  const { club } = await requireClubAccess(slug);
  const today = todayInTz(club.timezone);
  const base = `/club/${slug}/panel/clases`;

  const fijo = await prisma.recurringBooking.findFirst({
    where: { id, clubId: club.id, kind: "CLASS" },
    include: {
      court: { select: { name: true, sport: true } },
      customer: { select: { id: true, name: true, discountPct: true, privatePriceCents: true } },
      members: { include: { customer: { select: { id: true, name: true, discountPct: true, privatePriceCents: true } } } },
    },
  });
  if (!fijo) notFound();
  if (fijo.groupId) redirect(`${base}/asistencia/${fijo.groupId}?fecha=${sp.fecha ?? today}&hora=${minutesToTime(fijo.startMinutes)}`);

  // Fecha: la pedida si corresponde a esta clase; si no, la próxima.
  const fecha = sp.fecha && isValidDateStr(sp.fecha) ? sp.fecha : today;
  const vale = (d: string) =>
    dayOfWeekOf(d) === fijo.dayOfWeek && fijo.validFrom <= dateOnlyUtc(d) && (!fijo.validUntil || fijo.validUntil >= dateOnlyUtc(d));
  if (!vale(fecha)) {
    let d = fecha;
    for (let i = 0; i < 7 && dayOfWeekOf(d) !== fijo.dayOfWeek; i++) d = shiftDate(d, 1);
    if (!vale(d)) notFound();
    redirect(`${base}/clase/${fijo.id}?fecha=${d}`);
  }

  const ses = await prisma.classSession.findUnique({
    where: { recurringId_date: { recurringId: fijo.id, date: dateOnlyUtc(fecha) } },
    include: { attendance: { include: { customer: { select: { id: true, name: true, discountPct: true, privatePriceCents: true } } } } },
  });

  const personas = new Map<string, AlumnoDia>();
  const add = (c: { id: string; name: string; discountPct: number | null; privatePriceCents: number | null }) => {
    if (!personas.has(c.id)) personas.set(c.id, { customerId: c.id, name: c.name, status: null, discountPct: c.discountPct, privatePriceCents: c.privatePriceCents });
  };
  fijo.members.forEach((m) => add(m.customer));
  if (fijo.customer) add(fijo.customer);
  ses?.attendance.forEach((a) => add(a.customer));
  ses?.attendance.forEach((a) => {
    const p = personas.get(a.customerId);
    if (p && a.status !== "RECUPERA") p.status = a.status;
    else if (p) p.status = "PRESENTE";
  });

  const fijos = fijo.members.length
    ? fijo.members.map((m) => ({ id: m.customer.id, name: m.customer.name }))
    : fijo.customer
      ? [{ id: fijo.customer.id, name: fijo.customer.name }]
      : [];
  const sport = sportOf(fijo.court.sport);
  const prev = shiftDate(fecha, -7);
  const next = shiftDate(fecha, 7);

  return (
    <div className="space-y-4">
      <Link href={`${base}?fecha=${fecha}`} className="text-sm text-slate-400 hover:text-white">
        ← Calendario
      </Link>
      <div className="rounded-2xl border border-white/8 bg-surface/50 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <SportBadge sport={sport} />
          <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[11px] text-slate-300">clase fija semanal</span>
          {ses?.cancelled && <span className="rounded-md bg-red-500/20 px-1.5 py-0.5 text-[11px] text-red-200">no se dictó</span>}
        </div>
        <p className="mt-2 text-xl font-bold text-white">{fijo.customerName}</p>
        <p className="text-sm text-slate-300">
          {fmtDia(fecha)} · {minutesToTime(fijo.startMinutes)}–{minutesToTime(fijo.endMinutes)}
        </p>
        <p className="text-sm text-slate-400">
          {fijo.court.name}
          {fijo.instructor ? ` · ${fijo.instructor}` : ""} · normalmente {formatCents(fijo.priceCents)}
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
          <Link href={`?fecha=${prev}`} className="rounded-lg border border-white/10 py-2 text-center text-slate-300 hover:bg-white/5">
            ← Semana anterior
          </Link>
          <Link href={`?fecha=${next}`} className="rounded-lg border border-white/10 py-2 text-center text-slate-300 hover:bg-white/5">
            Semana siguiente →
          </Link>
        </div>
      </div>

      <ClaseDelDiaForm
        key={`${fecha}-${sp.r ?? ""}`}
        slug={slug}
        recurringId={fijo.id}
        date={fecha}
        futura={fecha > today}
        minutes={fijo.endMinutes - fijo.startMinutes}
        normalCents={fijo.priceCents}
        initialPriceCents={ses && !ses.cancelled ? ses.priceCents : null}
        initialCancelled={ses?.cancelled ?? false}
        initialNotes={ses?.notes ?? ""}
        alumnos={[...personas.values()]}
        precios={{ p1: club.classPrice1Cents, p2: club.classPrice2Cents, p3: club.classPrice3Cents }}
        action={guardarClaseDelDia}
        buscar={buscarPersonas}
        crear={crearAlumnoRapido}
      />

      <Card title="Alumnos de todas las semanas" count={fijos.length} hint="Sumá o sacá alumnos de esta clase fija">
        <ul className="space-y-1.5">
          {fijos.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-2 rounded-xl border border-white/8 bg-white/[0.02] px-3 py-2.5">
              <span className="text-sm text-white">{m.name}</span>
              {fijos.length > 1 && (
                <ConfirmForm action={quitarAlumnoFijo} message={`¿Sacar a ${m.name} de esta clase? Deja de aparecer las próximas semanas.`}>
                  <input type="hidden" name="slug" value={slug} />
                  <input type="hidden" name="recurringId" value={fijo.id} />
                  <input type="hidden" name="customerId" value={m.id} />
                  <SubmitButton pendingText="…" className="rounded-lg px-2 py-1 text-xs text-slate-400 hover:text-red-300">
                    Sacar
                  </SubmitButton>
                </ConfirmForm>
              )}
            </li>
          ))}
        </ul>
        <ActionForm
          action={agregarAlumnoFijo}
          submitLabel="Sumar a la clase"
          reset
          okText="✓ Sumado."
          className="mt-3 space-y-2"
          buttonClass="w-full rounded-xl border border-white/15 py-3 text-sm font-semibold text-white hover:bg-white/5 sm:w-auto sm:px-6"
        >
          <input type="hidden" name="slug" value={slug} />
          <input type="hidden" name="recurringId" value={fijo.id} />
          <PersonaPicker
            slug={slug}
            search={buscarPersonas}
            label="Sumar alumno"
            nameField="customerName"
            phoneField="customerPhone"
            idField="customerId"
            placeholder="Escribí el nombre (si es nuevo, se crea)"
            required
            inputClass="w-full rounded-xl border border-white/15 bg-surface px-3 py-3 text-base text-white placeholder:text-slate-500 focus:border-brand-400 focus:outline-none"
            labelClass="flex flex-col gap-1 text-sm font-medium text-slate-300"
          />
        </ActionForm>
      </Card>

      {ses && (
        <ConfirmForm action={restaurarClaseDelDia} message="¿Volver este día a como era? Se borra la asistencia y el monto vuelve al normal.">
          <input type="hidden" name="slug" value={slug} />
          <input type="hidden" name="recurringId" value={fijo.id} />
          <input type="hidden" name="date" value={fecha} />
          <SubmitButton pendingText="…" className="text-xs text-slate-500 hover:text-red-300">
            Deshacer cambios de este día
          </SubmitButton>
        </ConfirmForm>
      )}
      <p className="text-center text-xs text-slate-500">
        Para cambiar la clase de todas las semanas (día, hora, precio):{" "}
        <Link href={`/club/${slug}/panel/reservas/fijos/${fijo.id}`} className="text-brand-200 hover:underline">
          editar la clase fija
        </Link>
      </p>
    </div>
  );
}
