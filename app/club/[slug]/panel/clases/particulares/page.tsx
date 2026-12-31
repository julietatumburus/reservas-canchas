import Link from "next/link";
import { AddPanel } from "@/components/ui/card";
import { requireClubAccess } from "@/lib/club";
import { prisma } from "@/lib/prisma";
import { formatCents, minutesToTime } from "@/lib/slots";
import { todayInTz, dateOnlyUtc, shiftDate, dayOfWeekOf, localToUtc, utcToLocalMinutes } from "@/lib/availability";
import { buscarPersonas } from "../../actions";
import { crearParticular } from "../actions";
import { ParticularForm } from "@/components/clases/particular-form";
import { SportBadge, SportFilter } from "@/components/ui/sport-filter";
import { sportOf, parseSportParam, type Sport } from "@/lib/sports";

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
  sport: Sport;
  cancelada: boolean;
};

export default async function ParticularesPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ profe?: string; nueva?: string; deporte?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { club } = await requireClubAccess(slug);
  const tz = club.timezone;
  const today = todayInTz(tz);
  const hasta = shiftDate(today, DIAS - 1);

  const [courts, reservas, fijos] = await Promise.all([
    prisma.court.findMany({ where: { clubId: club.id, active: true }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, sport: true } }),
    prisma.booking.findMany({
      where: {
        clubId: club.id,
        kind: "CLASS",
        OR: [{ capacity: null }, { capacity: { lte: 3 } }],
        status: { in: ["CONFIRMED", "PENDING", "COMPLETED"] },
        startTime: { gte: localToUtc(today, 0, tz), lt: localToUtc(shiftDate(hasta, 1), 0, tz) },
      },
      include: { court: { select: { name: true, sport: true } } },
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
      include: {
        court: { select: { name: true, sport: true } },
        sessions: { where: { date: { gte: dateOnlyUtc(today), lte: dateOnlyUtc(hasta) } }, select: { date: true, priceCents: true, cancelled: true } },
      },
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
      sport: sportOf(b.court.sport),
      cancelada: false,
    };
  });
  for (let d = today; d <= hasta; d = shiftDate(d, 1)) {
    const dd = dateOnlyUtc(d);
    const dow = dayOfWeekOf(d);
    for (const f of fijos) {
      if (f.dayOfWeek === dow && f.validFrom <= dd && (!f.validUntil || f.validUntil >= dd)) {
        const ses = f.sessions.find((x) => x.date.getTime() === dd.getTime());
        items.push({
          key: `${f.id}-${d}`,
          date: d,
          start: f.startMinutes,
          end: f.endMinutes,
          alumno: f.customerName,
          profe: f.instructor,
          cancha: f.court.name,
          priceCents: ses?.cancelled ? 0 : (ses?.priceCents ?? f.priceCents),
          semanal: true,
          href: `/club/${slug}/panel/clases/clase/${f.id}?fecha=${d}`,
          sport: sportOf(f.court.sport),
          cancelada: ses?.cancelled ?? false,
        });
      }
    }
  }
  const profes = [...new Set(items.map((i) => i.profe).filter((p): p is string => Boolean(p)))].sort();
  const sports = [...new Set(courts.map((c) => sportOf(c.sport)))] as Sport[];
  const deporte = parseSportParam(sp.deporte, sports);
  const qs = (o: { profe?: string | null; deporte?: Sport | null }) => {
    const p = new URLSearchParams();
    const pr = o.profe === undefined ? sp.profe : o.profe;
    const de = o.deporte === undefined ? deporte : o.deporte;
    if (pr) p.set("profe", pr);
    if (de) p.set("deporte", de.toLowerCase());
    return `?${p.toString()}`;
  };
  const visibles = items
    .filter((i) => !sp.profe || i.profe === sp.profe)
    .filter((i) => !deporte || i.sport === deporte)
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
        <AddPanel label="Nueva clase particular" defaultOpen={items.length === 0 || Boolean(sp.nueva)}>
          <div>
            <ParticularForm
              slug={slug}
              today={today}
              courts={courts}
              profes={profes}
              defaultProfe={sp.profe ?? ""}
              precios={{ p1: club.classPrice1Cents, p2: club.classPrice2Cents, p3: club.classPrice3Cents }}
              action={crearParticular}
              buscar={buscarPersonas}
            />
          </div>
        </AddPanel>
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
        {sports.length > 1 && (
          <div className="mt-2">
            <SportFilter sports={sports} active={deporte} href={(x) => qs({ deporte: x })} />
          </div>
        )}
        {profes.length > 1 && (
          <div className="mt-2 flex flex-wrap gap-2">
            <Link href={qs({ profe: null })} className={`rounded-full border px-3 py-1 text-sm ${!sp.profe ? "border-brand-400/40 bg-brand-500/15 text-brand-200" : "border-white/10 text-slate-300"}`}>
              Todos
            </Link>
            {profes.map((p) => (
              <Link
                key={p}
                href={qs({ profe: p })}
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
                        <span className={`min-w-0 text-slate-200 ${i.cancelada ? "line-through opacity-60" : ""}`}>
                          {sports.length > 1 && <SportBadge sport={i.sport} className="mr-1.5" />}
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
                        <span className="text-xs text-slate-400">
                          {i.cancelada ? "no se dictó" : i.priceCents > 0 ? formatCents(i.priceCents) : ""} →
                        </span>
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
