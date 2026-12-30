import Link from "next/link";
import { AddPanel } from "@/components/ui/card";
import { requireClubAccess } from "@/lib/club";
import { prisma } from "@/lib/prisma";
import { formatCents } from "@/lib/slots";
import { todayInTz } from "@/lib/availability";
import { isMonthStr, monthLabel, monthOf, monthStart, packSummary, payMethodLabel, shiftMonth } from "@/lib/clases";
import { VenderPackForm, PagoForm } from "@/components/clases/vender-pack-form";
import { ConfirmForm } from "@/components/ui/confirm-form";
import { SubmitButton } from "@/components/ui/submit-button";
import { buscarPersonas } from "../../actions";
import { borrarPack, borrarPago, registrarPago, venderPack } from "../actions";

const fmtFecha = (d: Date) =>
  new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "2-digit", timeZone: "UTC" }).format(d);

export default async function PacksPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ mes?: string; ver?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { club, role, isSuperadmin } = await requireClubAccess(slug);
  const esAdmin = isSuperadmin || role === "OWNER" || role === "ADMIN";
  const today = todayInTz(club.timezone);
  const mes = sp.mes && isMonthStr(sp.mes) ? sp.mes : monthOf(today);
  const soloDeben = sp.ver === "deben";

  const [planes, packs, enGrupos] = await Promise.all([
    prisma.packPlan.findMany({ where: { clubId: club.id, active: true }, orderBy: [{ classes: "asc" }, { name: "asc" }] }),
    prisma.studentPack.findMany({
      where: { clubId: club.id, month: monthStart(mes) },
      orderBy: { customer: { name: "asc" } },
      include: {
        customer: { select: { id: true, name: true, phone: true } },
        payments: { orderBy: { paidAt: "asc" } },
        _count: { select: { attendance: { where: { debits: true } } } },
      },
    }),
    // Alumnos que están en algún grupo activo (para ver quién no tiene pack).
    prisma.groupMember.findMany({
      where: { group: { clubId: club.id, active: true } },
      select: { customer: { select: { id: true, name: true } }, group: { select: { name: true } } },
    }),
  ]);

  const filas = packs.map((p) => {
    const paid = p.payments.reduce((s, x) => s + x.amountCents, 0);
    return { p, paid, ...packSummary({ classes: p.classes, priceCents: p.priceCents, used: p._count.attendance, paidCents: paid }) };
  });
  const vendido = filas.reduce((s, f) => s + f.p.priceCents, 0);
  const cobrado = filas.reduce((s, f) => s + f.paid, 0);
  const porMedio = new Map<string, number>();
  for (const f of filas) for (const x of f.p.payments) porMedio.set(x.method, (porMedio.get(x.method) ?? 0) + x.amountCents);

  const conPack = new Set(packs.map((p) => p.customerId));
  const sinPack = new Map<string, { name: string; grupos: string[] }>();
  for (const m of enGrupos) {
    if (conPack.has(m.customer.id)) continue;
    const e = sinPack.get(m.customer.id) ?? { name: m.customer.name, grupos: [] };
    e.grupos.push(m.group.name);
    sinPack.set(m.customer.id, e);
  }

  const visibles = soloDeben ? filas.filter((f) => !f.pagado) : filas;
  const q = (o: Record<string, string>) => `?${new URLSearchParams({ mes, ...o })}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-white">Packs de {monthLabel(mes)}</h2>
        <div className="flex gap-2 text-sm">
          <Link href={`?mes=${shiftMonth(mes, -1)}`} className="rounded-lg border border-white/10 px-3 py-1.5 text-slate-300 hover:bg-white/5">
            ← {monthLabel(shiftMonth(mes, -1), true)}
          </Link>
          <Link href={`?mes=${shiftMonth(mes, 1)}`} className="rounded-lg border border-white/10 px-3 py-1.5 text-slate-300 hover:bg-white/5">
            {monthLabel(shiftMonth(mes, 1), true)} →
          </Link>
        </div>
      </div>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Packs" value={String(filas.length)} />
        <Stat label="Total" value={formatCents(vendido)} />
        <Stat label="Cobrado" value={formatCents(cobrado)} sub={[...porMedio].map(([m, c]) => `${payMethodLabel(m)} ${formatCents(c)}`).join(" · ")} />
        <Stat label="Falta cobrar" value={formatCents(Math.max(0, vendido - cobrado))} warn={vendido > cobrado} />
      </section>

      <AddPanel label={`Registrar pack de ${monthLabel(mes)}`} defaultOpen={filas.length === 0}>
        <div>
          <VenderPackForm
            slug={slug}
            month={mes}
            monthLabel={monthLabel(mes)}
            today={today}
            planes={planes.map((p) => ({ id: p.id, name: p.name, classes: p.classes, pricePesos: p.priceCents / 100 }))}
            action={venderPack}
            buscar={buscarPersonas}
          />
        </div>
      </AddPanel>

      <section>
        <div className="flex gap-2">
          <Link href={q({})} className={`rounded-full border px-3 py-1 text-sm ${!soloDeben ? "border-brand-400/40 bg-brand-500/15 text-brand-200" : "border-white/10 text-slate-300"}`}>
            Todos
          </Link>
          <Link href={q({ ver: "deben" })} className={`rounded-full border px-3 py-1 text-sm ${soloDeben ? "border-brand-400/40 bg-brand-500/15 text-brand-200" : "border-white/10 text-slate-300"}`}>
            Deben ({filas.filter((f) => !f.pagado).length})
          </Link>
        </div>
        <ul className="mt-3 space-y-2">
          {visibles.length === 0 && <li className="text-sm text-slate-400">No hay packs para mostrar.</li>}
          {visibles.map(({ p, paid, usadas, restantes, excedido, saldoCents, pagado }) => (
            <li key={p.id} className="rounded-2xl border border-white/8 bg-surface/50 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <Link href={`/club/${slug}/panel/clientes/${p.customer.id}`} className="font-semibold text-white hover:underline">
                    {p.customer.name}
                  </Link>
                  <p className="text-sm text-slate-400">
                    {p.name} ·{" "}
                    <span className={excedido ? "text-red-300" : ""}>
                      {restantes === null ? `${usadas} clases usadas` : `usó ${usadas} de ${p.classes}`}
                      {excedido ? " (excedido)" : restantes !== null ? ` · quedan ${restantes}` : ""}
                    </span>
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-semibold text-white">{formatCents(p.priceCents)}</p>
                  <p className={`text-xs ${pagado ? "text-emerald-300" : "text-amber-300"}`}>
                    {pagado ? "✓ Pagado" : paid > 0 ? `Pagó ${formatCents(paid)} · debe ${formatCents(saldoCents)}` : "No pagó"}
                  </p>
                </div>
              </div>
              {p.payments.length > 0 && (
                <ul className="mt-2 space-y-1 border-t border-white/5 pt-2 text-xs text-slate-400">
                  {p.payments.map((x) => (
                    <li key={x.id} className="flex items-center justify-between gap-2">
                      <span>
                        {fmtFecha(x.paidAt)} · {payMethodLabel(x.method)} · <span className="text-slate-200">{formatCents(x.amountCents)}</span>
                        {x.recordedBy ? ` · ${x.recordedBy}` : ""}
                      </span>
                      {esAdmin && (
                        <ConfirmForm action={borrarPago} message="¿Borrar este pago?">
                          <input type="hidden" name="slug" value={slug} />
                          <input type="hidden" name="id" value={x.id} />
                          <SubmitButton pendingText="…" className="px-1 text-slate-500 hover:text-red-300">
                            borrar
                          </SubmitButton>
                        </ConfirmForm>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-2 flex flex-wrap items-center gap-3">
                {!pagado && (
                  <details className="w-full">
                    <summary className="flex cursor-pointer list-none items-center justify-center rounded-xl border border-brand-400/30 bg-brand-500/10 py-2.5 text-sm font-semibold text-brand-100 [&::-webkit-details-marker]:hidden">
                      💵 Registrar pago
                    </summary>
                    <div className="mt-2">
                      <PagoForm slug={slug} packId={p.id} saldoPesos={saldoCents / 100} today={today} action={registrarPago} />
                    </div>
                  </details>
                )}
                {esAdmin && (
                  <ConfirmForm action={borrarPack} message={`¿Borrar el pack de ${p.customer.name}? También se borran sus pagos; las clases tomadas quedan "sin pack".`}>
                    <input type="hidden" name="slug" value={slug} />
                    <input type="hidden" name="id" value={p.id} />
                    <SubmitButton pendingText="…" className="text-xs text-slate-500 hover:text-red-300">
                      Borrar pack
                    </SubmitButton>
                  </ConfirmForm>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>

      {sinPack.size > 0 && (
        <section>
          <h3 className="font-semibold text-white">En grupos sin pack de {monthLabel(mes)} ({sinPack.size})</h3>
          <ul className="mt-2 flex flex-wrap gap-2">
            {[...sinPack].map(([id, s]) => (
              <li key={id}>
                <Link
                  href={`/club/${slug}/panel/clientes/${id}`}
                  className="block rounded-lg border border-amber-400/20 bg-amber-500/5 px-3 py-1.5 text-sm text-amber-100 hover:bg-amber-500/10"
                >
                  {s.name} <span className="text-xs text-amber-300/70">· {s.grupos.join(", ")}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Stat({ label, value, sub, warn }: { label: string; value: string; sub?: string; warn?: boolean }) {
  return (
    <div className="rounded-2xl border border-white/8 bg-surface/50 p-4">
      <p className="text-xs text-slate-400">{label}</p>
      <p className={`mt-1 text-base font-bold sm:text-xl ${warn ? "text-amber-300" : "text-white"}`}>{value}</p>
      {sub && <p className="mt-0.5 text-[11px] text-slate-500">{sub}</p>}
    </div>
  );
}
