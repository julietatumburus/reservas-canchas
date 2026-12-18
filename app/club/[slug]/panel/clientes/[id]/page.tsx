import Link from "next/link";
import { notFound } from "next/navigation";
import { requireClubAccess } from "@/lib/club";
import { prisma } from "@/lib/prisma";
import { DAYS, formatCents, minutesToTime } from "@/lib/slots";
import { digits } from "@/lib/customers";
import { editarPersona, borrarPersona } from "../../actions";
import { PersonaForm } from "@/components/panel/persona-form";
import { ConfirmForm } from "@/components/ui/confirm-form";
import { SubmitButton } from "@/components/ui/submit-button";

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

export default async function PersonaPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { club } = await requireClubAccess(slug);

  const p = await prisma.customer.findFirst({
    where: { id, clubId: club.id },
    include: {
      recurring: {
        where: { active: true },
        include: { court: { select: { name: true } } },
        orderBy: [{ dayOfWeek: "asc" }, { startMinutes: "asc" }],
      },
    },
  });
  if (!p) notFound();

  const [reservas, clases, agg] = await Promise.all([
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
          {p.type === "JUGADOR" ? "Jugador (reserva desde la app)" : p.userId ? "Alumno · también usa la app" : "Alumno"}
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

      {fijosVigentes.length > 0 && (
        <section className="mt-6">
          <p className="mb-2 text-sm font-semibold text-white">Turnos fijos</p>
          <div className="space-y-2">
            {fijosVigentes.map((r) => (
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

      <section className="mt-8 rounded-2xl border border-red-500/15 bg-red-500/5 p-5">
        <p className="text-sm font-semibold text-white">Borrar de la base</p>
        <p className="mt-1 text-xs text-slate-400">
          Sus reservas y turnos fijos no se borran: quedan con el nombre cargado.
        </p>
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
