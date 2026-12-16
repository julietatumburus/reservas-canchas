import { requireClubAccess } from "@/lib/club";
import { prisma } from "@/lib/prisma";
import { DAYS, minutesToTime, formatCents } from "@/lib/slots";
import { priceForSlot } from "@/lib/pricing";
import { TarifaForm } from "@/components/panel/tarifa-form";
import { crearTarifa, borrarTarifa } from "../actions";
import { SubmitButton } from "@/components/ui/submit-button";

const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const SPORT_LABEL: Record<string, string> = {
  PADEL: "Pádel",
  TENIS: "Tenis",
  FUTBOL: "Fútbol",
  OTRO: "Otro",
};

function diasTxt(days: number[]): string {
  const sorted = DAY_ORDER.filter((d) => days.includes(d));
  if (sorted.length === 7) return "Todos los días";
  if (sorted.length === 5 && [1, 2, 3, 4, 5].every((d) => days.includes(d))) return "Lun a Vie";
  if (sorted.length === 2 && days.includes(0) && days.includes(6)) return "Sáb y Dom";
  return sorted.map((d) => DAYS[d].slice(0, 3)).join(", ");
}

export default async function TarifasPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { club, role, isSuperadmin } = await requireClubAccess(slug);
  const canEdit = isSuperadmin || role === "OWNER" || role === "ADMIN";

  const [rules, courts] = await Promise.all([
    prisma.priceRule.findMany({
      where: { clubId: club.id },
      orderBy: [{ sport: "asc" }, { startMinutes: "asc" }],
    }),
    prisma.court.findMany({ where: { clubId: club.id }, select: { sport: true } }),
  ]);
  const sports = [...new Set(courts.map((c) => c.sport))];

  // Ejemplo de cálculo con la primera regla y su vecina, para que se entienda.
  const ejemplo = (() => {
    const lunes = rules.filter((r) => r.days.includes(1) && r.sport === null);
    if (lunes.length < 2) return null;
    const a = lunes[0];
    const s = Math.max(a.startMinutes, a.endMinutes - 30);
    const e = s + 90;
    const cents = priceForSlot({
      rules,
      sport: "-", // solo tarifas generales
      dayOfWeek: 1,
      startMinutes: s,
      endMinutes: e,
      fallbackCents: 0,
    });
    return `Un turno de 90′ el lunes de ${minutesToTime(s)} a ${minutesToTime(e)} cuesta ${formatCents(cents)}.`;
  })();

  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight text-white">Tarifas</h1>
      <p className="mt-1 max-w-2xl text-sm text-slate-400">
        Precio por hora según la franja horaria. El precio de cada turno se
        calcula solo: si un turno cruza dos franjas, se cobra cada parte con su
        tarifa. Una tarifa de un deporte tiene prioridad sobre la general. Donde
        no haya tarifa, se usa el precio cargado en los horarios de la cancha.
      </p>

      {canEdit && (
        <div className="mt-6">
          <TarifaForm slug={slug} sports={sports} crearAction={crearTarifa} />
        </div>
      )}

      <div className="mt-6 space-y-3">
        {rules.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-white/10 bg-surface/30 px-5 py-8 text-center text-sm text-slate-400">
            Sin tarifas por franja. Ej.: de 09:00 a 12:00 $30.000/h y de 12:00 a 22:00 $20.000/h.
          </p>
        ) : (
          rules.map((r) => (
            <div
              key={r.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/8 bg-surface/50 px-5 py-4"
            >
              <div>
                <p className="font-semibold text-white">
                  {minutesToTime(r.startMinutes)}–{minutesToTime(r.endMinutes % 1440)}
                  <span className="ml-2 text-brand-300">{formatCents(r.hourlyCents)}/h</span>
                </p>
                <p className="mt-0.5 text-sm text-slate-400">
                  {diasTxt(r.days)} · {r.sport ? `Solo ${SPORT_LABEL[r.sport] ?? r.sport}` : "Todas las canchas"}
                </p>
              </div>
              {canEdit && (
                <form action={borrarTarifa}>
                  <input type="hidden" name="slug" value={slug} />
                  <input type="hidden" name="id" value={r.id} />
                  <SubmitButton
                    pendingText="Borrando…"
                    className="rounded-lg border border-red-500/20 px-3 py-1.5 text-xs text-red-300 hover:bg-red-500/10"
                    >
                    Borrar
                  </SubmitButton>
                </form>
              )}
            </div>
          ))
        )}
      </div>

      {ejemplo && <p className="mt-4 text-sm text-slate-400">{ejemplo}</p>}
    </div>
  );
}
