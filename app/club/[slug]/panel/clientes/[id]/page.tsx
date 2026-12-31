import Link from "next/link";
import { notFound } from "next/navigation";
import { requireClubAccess } from "@/lib/club";
import { prisma } from "@/lib/prisma";
import { DAYS, formatCents, minutesToTime } from "@/lib/slots";
import { digits } from "@/lib/customers";
import { editarPersona, borrarPersona, unificarPersonas, buscarPersonas } from "../../actions";
import { PersonaPicker } from "@/components/panel/persona-picker";
import { PersonaForm } from "@/components/panel/persona-form";
import { ConfirmForm } from "@/components/ui/confirm-form";
import { SubmitButton } from "@/components/ui/submit-button";
import { todayInTz } from "@/lib/availability";
import { monthLabel, monthOf, packSummary, STATUS_LABEL } from "@/lib/clases";
import { VenderPackForm } from "@/components/clases/vender-pack-form";
import { desvincularAlumno, guardarPrecioEspecial, invitarAlumno, venderPack } from "../../clases/actions";
import { ActionForm } from "@/components/ui/action-form";
import { MoneyInput } from "@/components/ui/money-input";
import { InvitarAlumno } from "@/components/clases/invitar-alumno";

const fmt = (d: Date, tz: string) =>
  new Intl.DateTimeFormat("es-AR", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: tz,
  }).format(d);

export default async function PersonaPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; id: string }>;
  searchParams: Promise<{ noborrar?: string; unificado?: string }>;
}) {
  const { slug, id } = await params;
  const { noborrar, unificado } = await searchParams;
  const { club, role, isSuperadmin } = await requireClubAccess(slug);
  const esAdmin = isSuperadmin || role === "OWNER" || role === "ADMIN";

  const p = await prisma.customer.findFirst({
    where: { id, clubId: club.id },
    include: {
      user: { select: { email: true } },
      recurring: {
        where: { active: true },
        include: { court: { select: { name: true } } },
        orderBy: [{ dayOfWeek: "asc" }, { startMinutes: "asc" }],
      },
    },
  });
  if (!p) notFound();

  const today = todayInTz(club.timezone);
  const mesActual = monthOf(today);
  const [reservas, clases, agg, grupos, packs, asistencias, planes] = await Promise.all([
    prisma.booking.findMany({
      where: { clubId: club.id, customerId: p.id },
      include: { court: { select: { name: true } } },
      orderBy: { startTime: "desc" },
      take: 30,
    }),
    prisma.classAttendee.findMany({
      where: { customerId: p.id, booking: { clubId: club.id } },
      include: { booking: { select: { id: true, startTime: true, customerName: true } } },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    prisma.booking.aggregate({
      where: { clubId: club.id, customerId: p.id, status: { in: ["CONFIRMED", "COMPLETED"] } },
      _count: true,
      _sum: { priceCents: true },
    }),
    prisma.groupMember.findMany({
      where: { customerId: p.id, group: { clubId: club.id } },
      select: { days: true, group: { select: { id: true, name: true, active: true } } },
    }),
    prisma.studentPack.findMany({
      where: { clubId: club.id, customerId: p.id },
      orderBy: [{ month: "desc" }, { createdAt: "desc" }],
      take: 12,
      include: {
        payments: { select: { amountCents: true } },
        _count: { select: { attendance: { where: { debits: true } } } },
      },
    }),
    prisma.attendance.findMany({
      where: { customerId: p.id, session: { clubId: club.id } },
      orderBy: { session: { date: "desc" } },
      take: 15,
      include: { session: { select: { date: true, startMinutes: true, groupId: true, group: { select: { name: true } } } } },
    }),
    prisma.packPlan.findMany({ where: { clubId: club.id, active: true }, orderBy: [{ classes: "asc" }, { name: "asc" }] }),
  ]);
  const hoy = new Date();
  const wa = digits(p.phone);
  const fijosVigentes = p.recurring.filter((r) => !r.validUntil || r.validUntil >= hoy);

  return (
    <div className="max-w-2xl">
      <Link href={`/club/${slug}/panel/clientes`} className="text-sm text-slate-400 hover:text-white">
        ← Alumnos y jugadores
      </Link>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-bold tracking-tight text-white">{p.name}</h1>
        <span
          className={[
            "rounded-md px-2 py-0.5 text-xs font-medium",
            p.type === "JUGADOR" ? "bg-brand-500/20 text-brand-200" : "bg-violet-500/20 text-violet-200",
          ].join(" ")}
        >
          {p.type === "JUGADOR" ? "Jugador (se dio de alta en la app)" : "Alumno"}
        </span>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {wa && (
          <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" className="rounded-lg border border-white/15 px-3 py-1.5 text-sm text-slate-200 hover:bg-white/5">
            WhatsApp
          </a>
        )}
        {p.email && (
          <a href={`mailto:${p.email}`} className="rounded-lg border border-white/15 px-3 py-1.5 text-sm text-slate-200 hover:bg-white/5">
            {p.email}
          </a>
        )}
      </div>

      <div className="mt-5 grid grid-cols-3 gap-3">
        <Stat n={String(agg._count)} label="Reservas" />
        <Stat n={formatCents(agg._sum.priceCents ?? 0)} label="Total" />
        <Stat n={String(fijosVigentes.length)} label="Turnos fijos" />
      </div>

      <section className="mt-6 rounded-2xl border border-white/8 bg-surface/50 p-5">
        <p className="mb-4 text-sm font-semibold text-white">Datos</p>
        <PersonaForm
          slug={slug}
          action={editarPersona}
          submitLabel="Guardar cambios"
          persona={{ id: p.id, name: p.name, phone: p.phone ?? "", email: p.email ?? "", notes: p.notes ?? "" }}
        />
      </section>

      {fijosVigentes.filter((r) => !r.groupId).length > 0 && (
        <section className="mt-6">
          <p className="mb-2 text-sm font-semibold text-white">Turnos fijos</p>
          <div className="space-y-2">
            {fijosVigentes.filter((r) => !r.groupId).map((r) => (
              <Link
                key={r.id}
                href={`/club/${slug}/panel/reservas/fijos/${r.id}`}
                className="flex items-center justify-between rounded-xl border border-violet-400/20 bg-violet-500/5 px-4 py-3 text-sm hover:bg-violet-500/10"
              >
                <span className="text-slate-200">
                  {DAYS[r.dayOfWeek]} {minutesToTime(r.startMinutes)}–{minutesToTime(r.endMinutes)} · {r.court.name}
                  {r.kind === "CLASS" ? " · clase" : ""}
                </span>
                <span className="text-xs text-slate-400">Ver →</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="mt-6 rounded-2xl border border-white/8 bg-surface/50 p-5">
        <p className="text-sm font-semibold text-white">App del alumno</p>
        {p.userId ? (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-emerald-300">
              ✓ Tiene la app vinculada{p.user?.email ? ` (${p.user.email})` : ""}: ve sus packs y clases en “Mis clases”.
            </p>
            {p.type === "ALUMNO" && (
              <ConfirmForm action={desvincularAlumno} message="¿Desvincular su cuenta? Deja de ver sus clases en la app. Podés volver a invitarlo.">
                <input type="hidden" name="slug" value={slug} />
                <input type="hidden" name="id" value={p.id} />
                <SubmitButton pendingText="…" className="text-xs text-slate-500 hover:text-red-300">
                  Desvincular
                </SubmitButton>
              </ConfirmForm>
            )}
          </div>
        ) : (
          <div className="mt-2">
            <InvitarAlumno
              slug={slug}
              id={p.id}
              name={p.name}
              email={p.email ?? ""}
              phoneDigits={wa}
              invitadoEl={
                p.inviteSentAt && p.inviteExpires && p.inviteExpires > new Date()
                  ? new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "2-digit", timeZone: club.timezone }).format(p.inviteSentAt)
                  : null
              }
              action={invitarAlumno}
            />
          </div>
        )}
      </section>

      <section className="mt-6 rounded-2xl border border-white/8 bg-surface/50 p-5">
        <p className="text-sm font-semibold text-white">Clases</p>
        <p className="mt-1 text-sm text-slate-400">
          {grupos.length === 0
            ? "No está en ningún grupo."
            : grupos.map((m, i) => (
                <span key={m.group.id}>
                  {i > 0 && " · "}
                  <Link href={`/club/${slug}/panel/clases/grupos/${m.group.id}`} className="text-brand-200 hover:underline">
                    {m.group.name}
                  </Link>
                  {!m.group.active && " (archivado)"}
                </span>
              ))}
        </p>

        {packs.length > 0 && (
          <ul className="mt-3 space-y-1.5">
            {packs.map((k) => {
              const paid = k.payments.reduce((a, x) => a + x.amountCents, 0);
              const r = packSummary({ classes: k.classes, priceCents: k.priceCents, used: k._count.attendance, paidCents: paid });
              return (
                <li key={k.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/8 px-3 py-2 text-sm">
                  <span className="text-slate-200">
                    {monthLabel(k.month.toISOString().slice(0, 7))} · {k.name} ·{" "}
                    <span className={r.excedido ? "text-red-300" : "text-slate-400"}>
                      {k.classes === null ? `${r.usadas} clases` : `${r.usadas}/${k.classes}`}
                    </span>
                  </span>
                  <Link
                    href={`/club/${slug}/panel/clases/packs?mes=${k.month.toISOString().slice(0, 7)}`}
                    className={`text-xs ${r.pagado ? "text-emerald-300" : "text-amber-300"}`}
                  >
                    {r.pagado ? `✓ ${formatCents(k.priceCents)}` : `Debe ${formatCents(r.saldoCents)}`}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}

        <details className="mt-3">
          <summary className="cursor-pointer text-sm font-medium text-brand-200">+ Pack de {monthLabel(mesActual)}</summary>
          <div className="mt-3">
            <VenderPackForm
              slug={slug}
              month={mesActual}
              monthLabel={monthLabel(mesActual)}
              today={today}
              planes={planes.map((x) => ({ id: x.id, name: x.name, classes: x.classes, pricePesos: x.priceCents / 100 }))}
              action={venderPack}
              persona={{ id: p.id, name: p.name, phone: p.phone ?? "", discountPct: p.discountPct }}
            />
          </div>
        </details>

        <div className="mt-4 rounded-xl border border-white/8 bg-white/[0.02] p-4">
          <p className="text-sm font-medium text-white">Precio especial</p>
          {esAdmin ? (
            <ActionForm action={guardarPrecioEspecial} submitLabel="Guardar" className="mt-2 grid gap-3 sm:grid-cols-2" footerClass="sm:col-span-2" buttonClass="rounded-lg bg-brand-500/20 px-4 py-2 text-sm font-semibold text-brand-100 hover:bg-brand-500/30 disabled:opacity-60">
              <input type="hidden" name="slug" value={slug} />
              <input type="hidden" name="id" value={p.id} />
              <label className="flex flex-col gap-1 text-xs font-medium text-slate-400">
                Descuento en packs y clases (%)
                <input
                  name="discountPct"
                  type="number"
                  min={0}
                  max={100}
                  defaultValue={p.discountPct ?? ""}
                  placeholder="0"
                  className="w-full rounded-xl border border-white/15 bg-surface px-3 py-2.5 text-sm text-white focus:border-brand-400 focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-medium text-slate-400">
                Precio fijo por hora de su clase individual
                <MoneyInput name="privatePrice" defaultValue={p.privatePriceCents ? p.privatePriceCents / 100 : 0} placeholder="Usa la lista" />
              </label>
              <p className="text-[11px] text-slate-500 sm:col-span-2">
                Se aplica solo al vender un pack o agendar una particular (siempre podés cambiar el precio a mano). Lo ya cobrado no cambia.
              </p>
            </ActionForm>
          ) : (
            <p className="mt-1 text-sm text-slate-400">
              {p.discountPct ? `${p.discountPct}% de descuento` : "Sin descuento"}
              {p.privatePriceCents ? ` · clase individual ${formatCents(p.privatePriceCents)}/h` : ""}
            </p>
          )}
        </div>

        {asistencias.length > 0 && (
          <div className="mt-4">
            <p className="text-xs font-medium text-slate-400">Últimas clases</p>
            <ul className="mt-1 space-y-1 text-sm">
              {asistencias.map((a) => (
                <li key={a.id} className="flex justify-between gap-2 text-slate-300">
                  <span className="truncate">
                    {new Intl.DateTimeFormat("es-AR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "UTC" }).format(a.session.date)}
                    {a.session.startMinutes !== null ? ` ${minutesToTime(a.session.startMinutes)}` : ""} · {a.session.group?.name ?? "Clase"}
                  </span>
                  <span className="shrink-0 text-xs text-slate-400">
                    {STATUS_LABEL[a.status]}
                    {a.debits ? " · descontó" : ""}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="mt-6">
        <p className="mb-2 text-sm font-semibold text-white">Historial de reservas</p>
        {reservas.length === 0 && clases.length === 0 ? (
          <p className="rounded-xl border border-dashed border-white/10 px-4 py-6 text-center text-sm text-slate-500">
            Todavía no tiene reservas.
          </p>
        ) : (
          <div className="space-y-2">
            {reservas.map((b) => (
              <Link
                key={b.id}
                href={`/club/${slug}/panel/reservas/${b.id}/editar`}
                className="flex items-center justify-between gap-3 rounded-xl border border-white/8 bg-surface/50 px-4 py-3 text-sm hover:bg-white/[0.04]"
              >
                <span className="min-w-0 truncate capitalize text-slate-200">
                  {fmt(b.startTime, club.timezone)} · {b.court.name}
                  {b.kind === "CLASS" ? " · clase" : ""}
                </span>
                <span className="shrink-0 text-right text-xs">
                  <span className="block tabular-nums text-white">{formatCents(b.priceCents)}</span>
                  <span className={b.status === "PENDING" ? "text-amber-300" : "text-slate-500"}>
                    {b.status === "PENDING" ? "pendiente" : b.startTime > hoy ? "próxima" : "jugada"}
                  </span>
                </span>
              </Link>
            ))}
            {clases.map((c) => (
              <Link
                key={c.id}
                href={`/club/${slug}/panel/reservas/${c.booking.id}/editar`}
                className="flex items-center justify-between gap-3 rounded-xl border border-white/8 bg-surface/50 px-4 py-3 text-sm hover:bg-white/[0.04]"
              >
                <span className="min-w-0 truncate capitalize text-slate-200">
                  {fmt(c.booking.startTime, club.timezone)} · {c.booking.customerName ?? "Clase grupal"}
                </span>
                <span className="shrink-0 text-xs tabular-nums text-white">{formatCents(c.priceCents)}</span>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section id="unificar" className="mt-8 rounded-2xl border border-white/8 bg-surface/40 p-5">
        <p className="text-sm font-semibold text-white">¿Está cargado dos veces?</p>
        <p className="mt-1 text-xs text-slate-400">
          Si esta persona aparece repetida (por ejemplo, se registró sola en la app), buscá la otra ficha y juntalas.
          Todo (clases, packs, pagos, reservas) queda en esta. No se puede deshacer.
        </p>
        {unificado && <p className="mt-2 rounded-lg bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200">✓ Fichas unificadas.</p>}
        <ActionForm
          action={unificarPersonas}
          submitLabel="Juntar con esta ficha"
          pendingLabel="Juntando…"
          className="mt-3 space-y-2"
          buttonClass="w-full rounded-xl border border-white/15 px-4 py-3 text-sm font-semibold text-white hover:bg-white/5 sm:w-auto"
        >
          <input type="hidden" name="slug" value={slug} />
          <input type="hidden" name="id" value={p.id} />
          <PersonaPicker
            slug={slug}
            search={buscarPersonas}
            label="La otra ficha"
            nameField="otraNombre"
            phoneField="otraTel"
            idField="otraId"
            showPhone={false}
            placeholder="Buscá por nombre o teléfono"
            inputClass="w-full rounded-xl border border-white/15 bg-surface px-3 py-3 text-base text-white placeholder:text-slate-500 focus:border-brand-400 focus:outline-none"
            labelClass="flex flex-col gap-1 text-sm font-medium text-slate-300"
          />
        </ActionForm>
      </section>

      <section className="mt-8 rounded-2xl border border-red-500/15 bg-red-500/5 p-5">
        <p className="text-sm font-semibold text-white">Borrar de la base</p>
        <p className="mt-1 text-xs text-slate-400">
          Sus reservas y turnos fijos no se borran: quedan con el nombre cargado. Si tiene packs o
          asistencias de clases no se puede borrar (para no perder los pagos).
        </p>
        {noborrar && (
          <p className="mt-2 rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
            No se puede borrar: tiene packs o asistencias de clases registradas.
          </p>
        )}
        <ConfirmForm action={borrarPersona} message={`¿Borrar a ${p.name} de la base? Sus reservas quedan como están.`} className="mt-3">
          <input type="hidden" name="slug" value={slug} />
          <input type="hidden" name="id" value={p.id} />
          <SubmitButton
            pendingText="Borrando…"
            className="rounded-lg border border-red-500/30 px-4 py-2 text-sm font-medium text-red-300 hover:bg-red-500/10"
          >
            Borrar
          </SubmitButton>
        </ConfirmForm>
      </section>
    </div>
  );
}

function Stat({ n, label }: { n: string; label: string }) {
  return (
    <div className="rounded-2xl border border-white/8 bg-surface/50 p-4">
      <p className="text-base font-bold tabular-nums text-white sm:text-2xl">{n}</p>
      <p className="text-xs text-slate-400">{label}</p>
    </div>
  );
}
