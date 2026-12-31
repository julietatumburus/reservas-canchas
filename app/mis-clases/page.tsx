import { redirect } from "next/navigation";
import { auth, signOut } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { vincularPorEmail } from "@/lib/customers";
import { formatCents, minutesToTime } from "@/lib/slots";
import { todayInTz, dateOnlyUtc } from "@/lib/availability";
import { goesOn, monthLabel, monthOf, packSummary, payMethodLabel } from "@/lib/clases";
import { Logo } from "@/components/logo";
import { SubmitButton } from "@/components/ui/submit-button";
import { PlayerTabs } from "@/components/player/player-tabs";

export const metadata = { title: "Mis clases · MiCancha" };

const DIA = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const ORDEN = [1, 2, 3, 4, 5, 6, 0];
const ESTADO = {
  PRESENTE: { t: "Vino", c: "text-emerald-300" },
  RECUPERA: { t: "Recuperó", c: "text-sky-300" },
  AVISO: { t: "Avisó", c: "text-amber-300" },
  AUSENTE: { t: "Faltó", c: "text-red-300" },
} as const;
const fmtDia = (d: Date) =>
  new Intl.DateTimeFormat("es-AR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "UTC" }).format(d);

export default async function MisClasesPage({ searchParams }: { searchParams: Promise<{ bienvenido?: string }> }) {
  const session = await auth();
  if (!session?.user) redirect("/ingresar?callbackUrl=/mis-clases");
  const { bienvenido } = await searchParams;

  await vincularPorEmail(session.user.id, session.user.email);
  // Solo lo del propio alumno (fichas vinculadas a su cuenta).
  const fichas = await prisma.customer.findMany({
    where: { userId: session.user.id },
    select: {
      id: true,
      club: { select: { id: true, name: true, timezone: true } },
      groups: {
        where: { group: { active: true } },
        select: {
          days: true,
          group: {
            select: {
              name: true,
              instructor: true,
              schedules: {
                select: { dayOfWeek: true, startMinutes: true, endMinutes: true, validFrom: true, validUntil: true, court: { select: { name: true } } },
              },
            },
          },
        },
      },
      recurringMemberships: {
        where: { recurring: { active: true } },
        select: {
          recurring: {
            select: { dayOfWeek: true, startMinutes: true, endMinutes: true, validFrom: true, validUntil: true, instructor: true, court: { select: { name: true } } },
          },
        },
      },
      packs: {
        orderBy: [{ month: "desc" }, { createdAt: "desc" }],
        take: 12,
        select: {
          id: true,
          name: true,
          classes: true,
          priceCents: true,
          month: true,
          expiresAt: true,
          payments: { select: { amountCents: true, method: true, paidAt: true }, orderBy: { paidAt: "asc" } },
          _count: { select: { attendance: { where: { debits: true } } } },
        },
      },
      attendance: {
        orderBy: { session: { date: "desc" } },
        take: 60,
        select: {
          id: true,
          status: true,
          debits: true,
          session: { select: { date: true, startMinutes: true, group: { select: { name: true } } } },
        },
      },
    },
  });
  const conClases = fichas.filter((f) => f.groups.length + f.packs.length + f.attendance.length + f.recurringMemberships.length > 0);

  async function cerrarSesion() {
    "use server";
    await signOut({ redirectTo: "/" });
  }

  return (
    <div className="bg-grid flex min-h-screen flex-col">
      <header className="border-b border-white/8">
        <div className="mx-auto flex h-16 w-full max-w-3xl items-center justify-between px-5">
          <Logo href="/" />
          <div className="flex items-center gap-3">
            <span className="hidden text-xs text-slate-500 sm:block">{session.user.email}</span>
            <form action={cerrarSesion}>
              <SubmitButton pendingText="Saliendo…" className="rounded-lg border border-white/10 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/5">
                Salir
              </SubmitButton>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-8">
        <PlayerTabs active="clases" />
        <h1 className="text-2xl font-bold tracking-tight text-white">Mis clases</h1>
        <p className="mt-1 text-sm text-slate-400">Tu pack del mes, las clases que te quedan y tu asistencia.</p>

        {bienvenido && (
          <p className="mt-4 rounded-xl border border-emerald-400/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
            ✓ ¡Listo! Tu cuenta quedó vinculada.
          </p>
        )}

        {conClases.length === 0 && (
          <p className="mt-8 rounded-2xl border border-dashed border-white/10 bg-surface/30 px-5 py-8 text-center text-sm text-slate-400">
            Todavía no tenés clases. Si vas a clases en un club, pedile que te mande la invitación.
          </p>
        )}

        {conClases.map((f) => {
          const today = todayInTz(f.club.timezone);
          const todayD = dateOnlyUtc(today);
          const mes = monthOf(today);
          const packsMes = f.packs.filter((k) => k.month.toISOString().slice(0, 7) === mes);
          const anteriores = f.packs.filter((k) => k.month.toISOString().slice(0, 7) < mes);
          const horarios = f.groups
            .flatMap((m) =>
              m.group.schedules
                .filter((s) => s.validFrom <= todayD && (!s.validUntil || s.validUntil >= todayD) && goesOn(m.days, s.dayOfWeek))
                .map((s) => ({ ...s, grupo: m.group.name, profe: m.group.instructor })),
            )
            .concat(
              f.recurringMemberships
                .map((m) => m.recurring)
                .filter((s) => s.validFrom <= todayD && (!s.validUntil || s.validUntil >= todayD))
                .map((s) => ({ ...s, grupo: "Clase particular", profe: s.instructor })),
            )
            .sort((a, b) => ORDEN.indexOf(a.dayOfWeek) - ORDEN.indexOf(b.dayOfWeek) || a.startMinutes - b.startMinutes);
          const asisMes = f.attendance.filter((a) => a.session.date.toISOString().slice(0, 7) === mes);
          const vinoMes = asisMes.filter((a) => a.status === "PRESENTE" || a.status === "RECUPERA").length;

          return (
            <section key={f.id} className="mt-8">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-400">{f.club.name}</h2>

              {/* Pack del mes */}
              <div className="mt-3 space-y-3">
                {packsMes.length === 0 ? (
                  f.groups.length + f.packs.length === 0 ? null : (
                  <div className="rounded-2xl border border-amber-400/20 bg-amber-500/5 p-5">
                    <p className="font-semibold text-amber-100">Sin pack en {monthLabel(mes)}</p>
                    <p className="mt-1 text-sm text-amber-200/70">Consultá con el club para renovarlo.</p>
                  </div>
                  )
                ) : (
                  packsMes.map((k) => {
                    const paid = k.payments.reduce((s, x) => s + x.amountCents, 0);
                    const r = packSummary({ classes: k.classes, priceCents: k.priceCents, used: k._count.attendance, paidCents: paid });
                    const pct = k.classes ? Math.min(100, (r.usadas / k.classes) * 100) : 0;
                    return (
                      <div key={k.id} className="rounded-2xl border border-white/8 bg-surface/60 p-5">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <p className="text-xs text-slate-400">Tu pack de {monthLabel(mes)}</p>
                            <p className="mt-0.5 text-lg font-bold text-white">{k.name}</p>
                          </div>
                          <div className="text-right">
                            {r.restantes === null ? (
                              <p className="text-2xl font-bold text-white">Libre</p>
                            ) : (
                              <p className={`text-2xl font-bold ${r.excedido ? "text-red-300" : "text-white"}`}>
                                {Math.max(0, r.restantes)}
                                <span className="text-sm font-normal text-slate-400"> {r.restantes === 1 ? "clase" : "clases"} te quedan</span>
                              </p>
                            )}
                          </div>
                        </div>
                        {k.classes !== null && (
                          <div className="mt-3 h-2 rounded-full bg-white/10">
                            <div className={`h-2 rounded-full ${r.excedido ? "bg-red-400" : "bg-brand-400"}`} style={{ width: `${pct}%` }} />
                          </div>
                        )}
                        <p className="mt-2 text-sm text-slate-400">
                          {k.classes === null ? `Usaste ${r.usadas} clases` : `Usaste ${r.usadas} de ${k.classes}`} · vence el{" "}
                          {new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "long", timeZone: "UTC" }).format(k.expiresAt)}
                        </p>
                        <p className={`mt-1 text-sm ${r.pagado ? "text-emerald-300" : "text-amber-300"}`}>
                          {r.pagado
                            ? `✓ Pagado (${formatCents(k.priceCents)})`
                            : paid > 0
                              ? `Pagaste ${formatCents(paid)} · falta ${formatCents(r.saldoCents)}`
                              : `Pendiente de pago: ${formatCents(k.priceCents)}`}
                        </p>
                        {k.payments.length > 0 && (
                          <p className="mt-1 text-xs text-slate-500">
                            {k.payments.map((x) => `${fmtDia(x.paidAt)} ${payMethodLabel(x.method)} ${formatCents(x.amountCents)}`).join(" · ")}
                          </p>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Horarios */}
              {horarios.length > 0 && (
                <div className="mt-4 rounded-2xl border border-white/8 bg-surface/40 p-5">
                  <p className="text-sm font-semibold text-white">Tus horarios</p>
                  <ul className="mt-2 space-y-1 text-sm text-slate-300">
                    {horarios.map((h, i) => (
                      <li key={i}>
                        <span className="font-medium text-white">{DIA[h.dayOfWeek]}</span> {minutesToTime(h.startMinutes)}–
                        {minutesToTime(h.endMinutes)} · {h.grupo}
                        <span className="text-slate-500">
                          {" "}
                          · {h.court.name}
                          {h.profe ? ` · ${h.profe}` : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Asistencia */}
              <div className="mt-4 rounded-2xl border border-white/8 bg-surface/40 p-5">
                <p className="text-sm font-semibold text-white">
                  Asistencia {asisMes.length > 0 && <span className="font-normal text-slate-400">· este mes viniste {vinoMes} {vinoMes === 1 ? "vez" : "veces"}</span>}
                </p>
                {f.attendance.length === 0 ? (
                  <p className="mt-2 text-sm text-slate-500">Todavía no hay clases registradas.</p>
                ) : (
                  <ul className="mt-2 divide-y divide-white/5 text-sm">
                    {f.attendance.map((a) => (
                      <li key={a.id} className="flex items-center justify-between gap-3 py-2">
                        <span className="min-w-0 truncate text-slate-300">
                          <span className="capitalize">{fmtDia(a.session.date)}</span>
                          {a.session.startMinutes !== null ? ` ${minutesToTime(a.session.startMinutes)}` : ""}
                          {a.session.group ? ` · ${a.session.group.name}` : ""}
                        </span>
                        <span className="shrink-0 text-right text-xs">
                          <span className={ESTADO[a.status].c}>{ESTADO[a.status].t}</span>
                          <span className="block text-slate-500">{a.debits ? "descontó del pack" : "no descontó"}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {anteriores.length > 0 && (
                <details className="mt-4 rounded-2xl border border-white/8 bg-surface/30 p-5">
                  <summary className="cursor-pointer text-sm font-semibold text-slate-200">Packs anteriores</summary>
                  <ul className="mt-2 space-y-1 text-sm">
                    {anteriores.map((k) => {
                      const paid = k.payments.reduce((s, x) => s + x.amountCents, 0);
                      const r = packSummary({ classes: k.classes, priceCents: k.priceCents, used: k._count.attendance, paidCents: paid });
                      return (
                        <li key={k.id} className="flex justify-between gap-2 text-slate-300">
                          <span>
                            {monthLabel(k.month.toISOString().slice(0, 7))} · {k.name} ·{" "}
                            {k.classes === null ? `${r.usadas} clases` : `${r.usadas}/${k.classes}`}
                          </span>
                          <span className={`text-xs ${r.pagado ? "text-emerald-300" : "text-amber-300"}`}>
                            {r.pagado ? "Pagado" : `Debe ${formatCents(r.saldoCents)}`}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </details>
              )}
            </section>
          );
        })}
      </main>
    </div>
  );
}
