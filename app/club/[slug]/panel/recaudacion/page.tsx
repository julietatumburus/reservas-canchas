import Link from "next/link";
import { redirect } from "next/navigation";
import { requireClubAccess } from "@/lib/club";
import { todayInTz } from "@/lib/availability";
import { formatCents } from "@/lib/slots";
import { monthRevenue, parseMonth, shiftMonth, type Bucket } from "@/lib/revenue";
import { prisma } from "@/lib/prisma";
import { SPORT, sportOf, parseSportParam, type Sport } from "@/lib/sports";
import { SportFilter } from "@/components/ui/sport-filter";

const fmtMes = (month: string) =>
  new Intl.DateTimeFormat("es-AR", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${month}-01T12:00:00Z`),
  );
const fmtMesCorto = (month: string) =>
  new Intl.DateTimeFormat("es-AR", { month: "short", year: "2-digit", timeZone: "UTC" }).format(
    new Date(`${month}-01T12:00:00Z`),
  );

export default async function RecaudacionPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ mes?: string; deporte?: string }>;
}) {
  const { slug } = await params;
  const { club, role, isSuperadmin } = await requireClubAccess(slug);
  // La plata es info del dueño/admin, no del staff.
  if (!isSuperadmin && role === "STAFF") redirect(`/club/${slug}/panel`);

  const sp = await searchParams;
  const actual = todayInTz(club.timezone).slice(0, 7);
  const month = parseMonth(sp.mes) ?? actual;

  // Pádel y tenis por separado (si el club tiene los dos).
  const courts = await prisma.court.findMany({ where: { clubId: club.id }, select: { sport: true } });
  const sports = [...new Set(courts.map((c) => sportOf(c.sport)))] as Sport[];
  const deporte = parseSportParam(sp.deporte, sports);

  const meses = Array.from({ length: 6 }, (_, i) => shiftMonth(month, i - 5));
  const historial = await Promise.all(meses.map((m) => monthRevenue(club, m, deporte)));
  const r = historial[historial.length - 1];
  const maxTotal = Math.max(1, ...historial.map((h) => h.total));

  const base = `/club/${slug}/panel/recaudacion`;
  const dq = deporte ? `deporte=${deporte.toLowerCase()}` : "";
  const link = (mes: string | null) => {
    const q = [mes ? `mes=${mes}` : "", dq].filter(Boolean).join("&");
    return q ? `${base}?${q}` : base;
  };

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Recaudación{deporte ? ` · ${SPORT[deporte].icon} ${SPORT[deporte].label}` : ""}
          </h1>
          <p className="mt-1 text-sm capitalize text-slate-400">{fmtMes(month)}</p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href={link(shiftMonth(month, -1))}
            className="rounded-lg border border-white/15 px-3 py-2 text-sm text-slate-200 hover:bg-white/5"
          >
            ← Anterior
          </Link>
          {month !== actual && (
            <Link
              href={link(null)}
              className="rounded-lg border border-white/15 px-3 py-2 text-sm text-slate-200 hover:bg-white/5"
            >
              Este mes
            </Link>
          )}
          <Link
            href={link(shiftMonth(month, 1))}
            className="rounded-lg border border-white/15 px-3 py-2 text-sm text-slate-200 hover:bg-white/5"
          >
            Siguiente →
          </Link>
        </div>
      </div>

      {sports.length > 1 && (
        <div className="mt-4">
          <SportFilter
            sports={sports}
            active={deporte}
            href={(x) => {
              const q = [month !== actual ? `mes=${month}` : "", x ? `deporte=${x.toLowerCase()}` : ""].filter(Boolean).join("&");
              return q ? `${base}?${q}` : base;
            }}
          />
        </div>
      )}

      {/* Por deporte (solo viendo todos) */}
      {sports.length > 1 && !deporte && r.porDeporte.length > 0 && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {r.porDeporte.map((d) => (
            <Link
              key={d.sport}
              href={`${base}?${[month !== actual ? `mes=${month}` : "", `deporte=${d.sport.toLowerCase()}`].filter(Boolean).join("&")}`}
              className={`block rounded-2xl border p-4 hover:brightness-110 ${SPORT[d.sport].block}`}
            >
              <p className="text-sm font-semibold text-white">
                {SPORT[d.sport].icon} {SPORT[d.sport].label}
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-white">{formatCents(d.total)}</p>
              <p className="mt-1 text-xs text-slate-300">
                Canchas {formatCents(d.reservas)} · Clases {formatCents(d.clases)}
              </p>
            </Link>
          ))}
        </div>
      )}

      {/* Totales */}
      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <Total label="Total del mes" cents={r.total} highlight />
        <Total label="Reservas de cancha" cents={r.totalReservas} />
        <Total label="Clases" cents={r.totalClases} />
      </div>

      {/* Detalle */}
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Card title="Reservas de cancha">
          <Row label="Reservas sueltas" b={r.reservas} />
          <Row label="Turnos fijos" b={r.reservasFijas} />
          <RowTotal cents={r.totalReservas} />
        </Card>
        <Card title="Clases">
          <Row label="Clases sueltas" b={r.clases} unit="clase" />
          <Row label="Clases fijas" b={r.clasesFijas} unit="clase" />
          <RowTotal cents={r.totalClases} />
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Clases por profesor">
          {r.porProfesor.length === 0 ? (
            <p className="text-sm text-slate-500">No hay clases este mes.</p>
          ) : (
            r.porProfesor.map((p) => (
              <Row key={p.name} label={p.name} b={{ count: p.count, cents: p.cents }} unit="clase" />
            ))
          )}
        </Card>
        <Card title="Cobrado online (señas)">
          <p className="text-2xl font-bold text-white">{formatCents(r.seniasOnlineCents)}</p>
          <p className="mt-1 text-xs text-slate-400">
            Señas aprobadas este mes (MercadoPago o confirmadas a mano). Ya está
            incluido en el total de arriba: el resto se cobra en el club.
          </p>
        </Card>
      </div>

      {/* Últimos 6 meses */}
      <Card title="Últimos 6 meses" className="mt-4">
        <div className="space-y-2">
          {historial.map((h) => (
            <Link
              key={h.month}
              href={link(h.month)}
              className={[
                "grid grid-cols-[64px_1fr_auto] items-center gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-white/5",
                h.month === month ? "bg-white/5" : "",
              ].join(" ")}
            >
              <span className="capitalize text-slate-300">{fmtMesCorto(h.month)}</span>
              <span className="flex h-3 overflow-hidden rounded-full bg-white/5">
                <span
                  className="bg-brand-400"
                  style={{ width: `${(h.totalReservas / maxTotal) * 100}%` }}
                  title={`Reservas ${formatCents(h.totalReservas)}`}
                />
                <span
                  className="bg-accent-400"
                  style={{ width: `${(h.totalClases / maxTotal) * 100}%` }}
                  title={`Clases ${formatCents(h.totalClases)}`}
                />
              </span>
              <span className="text-right font-medium tabular-nums text-white">
                {formatCents(h.total)}
              </span>
            </Link>
          ))}
        </div>
        <div className="mt-3 flex gap-4 text-xs text-slate-400">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-brand-400" /> Reservas
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-accent-400" /> Clases
          </span>
        </div>
      </Card>

      <p className="mt-4 text-xs text-slate-500">
        Se cuenta el precio de las reservas y clases confirmadas del mes (incluye
        turnos y clases fijas, salvo los días con la cancha cerrada). Las
        reservas pendientes de pago no suman.
      </p>
    </div>
  );
}

function Total({ label, cents, highlight }: { label: string; cents: number; highlight?: boolean }) {
  return (
    <div
      className={[
        "rounded-2xl border p-5",
        highlight ? "border-brand-400/30 bg-brand-500/10" : "border-white/8 bg-surface/50",
      ].join(" ")}
    >
      <p className="text-xs text-slate-400">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums text-white">{formatCents(cents)}</p>
    </div>
  );
}

function Card({
  title,
  children,
  className = "",
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`rounded-2xl border border-white/8 bg-surface/50 p-5 ${className}`}>
      <p className="mb-3 text-sm font-semibold text-white">{title}</p>
      {children}
    </div>
  );
}

function Row({ label, b, unit = "turno" }: { label: string; b: Bucket; unit?: string }) {
  return (
    <div className="flex items-center justify-between border-b border-white/5 py-2 text-sm last:border-0">
      <span className="text-slate-300">
        {label}{" "}
        <span className="text-xs text-slate-500">
          · {b.count} {unit}
          {b.count === 1 ? "" : "s"}
        </span>
      </span>
      <span className="tabular-nums text-white">{formatCents(b.cents)}</span>
    </div>
  );
}

function RowTotal({ cents }: { cents: number }) {
  return (
    <div className="mt-1 flex items-center justify-between pt-2 text-sm font-semibold">
      <span className="text-slate-200">Total</span>
      <span className="tabular-nums text-white">{formatCents(cents)}</span>
    </div>
  );
}
