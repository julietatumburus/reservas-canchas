import Link from "next/link";
import { requireClubAccess } from "@/lib/club";
import { prisma } from "@/lib/prisma";
import { formatCents, minutesToTime } from "@/lib/slots";
import { todayInTz, dateOnlyUtc, shiftDate, dayOfWeekOf, localToUtc, utcToLocalMinutes } from "@/lib/availability";
import { ActionForm } from "@/components/ui/action-form";
import { MoneyInput } from "@/components/ui/money-input";
import { PersonaPicker } from "@/components/panel/persona-picker";
import { inputClass, labelClass } from "@/components/clases/grupo-fields";
import { buscarPersonas } from "../../actions";
import { crearParticular } from "../actions";

const DIAS = 14;

type Item = {
  key: string;
  date: string;
  start: number;
  end: number;
  alumno: string;
  profe: string | null;
  cancha: string;
  priceCents: number;
  semanal: boolean;
  href: string;
};

export default async function ParticularesPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ profe?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { club } = await requireClubAccess(slug);
  const tz = club.timezone;
  const today = todayInTz(tz);
  const hasta = shiftDate(today, DIAS - 1);

  const [courts, reservas, fijos] = await Promise.all([
    prisma.court.findMany({ where: { clubId: club.id, active: true }, orderBy: { createdAt: "asc" }, select: { id: true, name: true } }),
    prisma.booking.findMany({
      where: {
        clubId: club.id,
        kind: "CLASS",
        capacity: null,
        status: { in: ["CONFIRMED", "PENDING", "COMPLETED"] },
        startTime: { gte: localToUtc(today, 0, tz), lt: localToUtc(shiftDate(hasta, 1), 0, tz) },
      },
      include: { court: { select: { name: true } } },
      orderBy: { startTime: "asc" },
    }),
    prisma.recurringBooking.findMany({
      where: {
        clubId: club.id,
        kind: "CLASS",
        groupId: null,
        active: true,
        validFrom: { lte: dateOnlyUtc(hasta) },
        OR: [{ validUntil: null }, { validUntil: { gte: dateOnlyUtc(today) } }],
      },
      include: { court: { select: { name: true } } },
    }),
  ]);

  const items: Item[] = reservas.map((b) => {
    const date = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(b.startTime);
    return {
      key: b.id,
      date,
      start: utcToLocalMinutes(b.startTime, tz),
      end: utcToLocalMinutes(b.endTime, tz),
      alumno: b.customerName ?? "Clase",
      profe: b.instructor,
      cancha: b.court.name,
      priceCents: b.priceCents,
      semanal: false,
      href: `/club/${slug}/panel/reservas/${b.id}/editar`,
    };
  });
  for (let d = today; d <= hasta; d = shiftDate(d, 1)) {
    const dd = dateOnlyUtc(d);
    const dow = dayOfWeekOf(d);
    for (const f of fijos) {
      if (f.dayOfWeek === dow && f.validFrom <= dd && (!f.validUntil || f.validUntil >= dd)) {
        items.push({
          key: `${f.id}-${d}`,
          date: d,
          start: f.startMinutes,
          end: f.endMinutes,
          alumno: f.customerName,
          profe: f.instructor,
          cancha: f.court.name,
          priceCents: f.priceCents,
          semanal: true,
          href: `/club/${slug}/panel/reservas/fijos/${f.id}`,
        });
      }
    }
  }
  const profes = [...new Set(items.map((i) => i.profe).filter((p): p is string => Boolean(p)))].sort();
  const visibles = items
    .filter((i) => !sp.profe || i.profe === sp.profe)
    .sort((a, b) => (a.date + String(a.start).padStart(4, "0")).localeCompare(b.date + String(b.start).padStart(4, "0")));
  const porDia = new Map<string, Item[]>();
  for (const i of visibles) porDia.set(i.date, [...(porDia.get(i.date) ?? []), i]);
  const total = visibles.reduce((s, i) => s + i.priceCents, 0);

  const fmtDia = (d: string) => {
    const s = new Intl.DateTimeFormat("es-AR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(dateOnlyUtc(d));
    return (d === today ? "Hoy · " : d === shiftDate(today, 1) ? "Mañana · " : "") + s.charAt(0).toUpperCase() + s.slice(1);
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-white">Clases particulares</h2>
        <p className="text-sm text-slate-400">
          Cargalas acá y quedan en el calendario: la cancha se ve ocupada en la agenda de Reservas.
        </p>
      </div>

      {courts.length === 0 ? (
        <p className="text-sm text-amber-300">Primero creá canchas en la sección Canchas.</p>
      ) : (
        <details className="rounded-2xl border border-white/8 bg-surface/30 p-4" open={items.length === 0}>
          <summary className="cursor-pointer text-sm font-semibold text-brand-200">+ Nueva clase particular</summary>
          <ActionForm
            action={crearParticular}
            submitLabel="Agendar clase"
            reset
            okText="✓ Clase agendada."
            className="mt-4 grid gap-3 sm:grid-cols-3"
            footerClass="sm:col-span-3"
          >
            <input type="hidden" name="slug" value={slug} />
            <div className="sm:col-span-3">
              <PersonaPicker slug={slug} search={buscarPersonas} label="Alumno" inputClass={inputClass} labelClass={labelClass} />
            </div>
            <label className={labelClass}>
              Fecha
              <input type="date" name="date" required min={today} defaultValue={today} className={inputClass} />
            </label>
            <label className={labelClass}>
              Hora
              <input type="time" name="start" required step={900} defaultValue="18:00" className={inputClass} />
            </label>
            <label className={labelClass}>
              Duración
              <select name="duration" defaultValue="60" className={inputClass}>
                <option value="30">30 min</option>
                <option value="45">45 min</option>
                <option value="60">1 h</option>
                <option value="90">1 h 30</option>
                <option value="120">2 h</option>
              </select>
            </label>
            <label className={labelClass}>
              Cancha
              <select name="courtId" className={inputClass}>
                {courts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className={labelClass}>
              Profe
              <input name="instructor" maxLength={60} defaultValue={sp.profe ?? ""} list="profes" className={inputClass} />
              <datalist id="profes">
                {profes.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </label>
            <label className={labelClass}>
              Precio
              <MoneyInput name="price" />
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-300 sm:col-span-3">
              <input type="checkbox" name="semanal" value="1" className="h-4 w-4 accent-brand-400" />
              Se repite todas las semanas (mismo día y hora)
            </label>
          </ActionForm>
        </details>
      )}

      <section>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold text-white">Próximos {DIAS} días</h3>
          {visibles.length > 0 && (
            <p className="text-sm text-slate-400">
              {visibles.length} clase{visibles.length === 1 ? "" : "s"} · {formatCents(total)}
            </p>
          )}
        </div>
        {profes.length > 1 && (
          <div className="mt-2 flex flex-wrap gap-2">
            <Link href="?" className={`rounded-full border px-3 py-1 text-sm ${!sp.profe ? "border-brand-400/40 bg-brand-500/15 text-brand-200" : "border-white/10 text-slate-300"}`}>
              Todos
            </Link>
            {profes.map((p) => (
              <Link
                key={p}
                href={`?profe=${encodeURIComponent(p)}`}
                className={`rounded-full border px-3 py-1 text-sm ${sp.profe === p ? "border-brand-400/40 bg-brand-500/15 text-brand-200" : "border-white/10 text-slate-300"}`}
              >
                {p}
              </Link>
            ))}
          </div>
        )}
        {porDia.size === 0 ? (
          <p className="mt-3 rounded-2xl border border-dashed border-white/10 bg-surface/30 px-5 py-6 text-center text-sm text-slate-400">
            No hay clases particulares en los próximos {DIAS} días.
          </p>
        ) : (
          <div className="mt-3 space-y-4">
            {[...porDia].map(([d, lista]) => (
              <div key={d}>
                <p className={`text-sm font-semibold ${d === today ? "text-brand-200" : "text-slate-300"}`}>{fmtDia(d)}</p>
                <ul className="mt-1.5 space-y-1.5">
                  {lista.map((i) => (
                    <li key={i.key}>
                      <Link
                        href={i.href}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-400/20 bg-violet-500/5 px-4 py-2.5 text-sm hover:bg-violet-500/10"
                      >
                        <span className="min-w-0 text-slate-200">
                          <span className="font-semibold text-white">
                            {minutesToTime(i.start)}–{minutesToTime(i.end)}
                          </span>{" "}
                          {i.alumno}
                          <span className="text-slate-400">
                            {" "}
                            · {i.cancha}
                            {i.profe ? ` · ${i.profe}` : ""}
                          </span>
                          {i.semanal && (
                            <span className="ml-2 rounded bg-white/10 px-1.5 py-0.5 text-[10px] uppercase text-slate-300">semanal</span>
                          )}
                        </span>
                        <span className="text-xs text-slate-400">{i.priceCents > 0 ? formatCents(i.priceCents) : ""} →</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
        <p className="mt-3 text-xs text-slate-500">
          También aparecen las clases particulares cargadas desde la agenda. Para cambiar o cancelar una, tocála.
        </p>
      </section>
    </div>
  );
}
