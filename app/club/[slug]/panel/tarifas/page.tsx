import { requireClubAccess } from "@/lib/club";
import { prisma } from "@/lib/prisma";
import { DAYS, minutesToTime, formatCents } from "@/lib/slots";
import { TarifaForm } from "@/components/panel/tarifa-form";
import { crearTarifa, borrarTarifa, guardarPrecioHora } from "../actions";
import { MoneyInput } from "@/components/ui/money-input";
import { SubmitButton } from "@/components/ui/submit-button";
import { ConfirmForm } from "@/components/ui/confirm-form";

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

  const base = club.baseHourlyCents;
  const DURS = [60, 90, 120];
  const precio = (min: number) => formatCents(Math.round((base * min) / 60 / 100) * 100);

  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight text-white">Tarifas</h1>
      <p className="mt-1 max-w-2xl text-sm text-slate-400">
        Cargás el precio por hora y cada turno se calcula solo según su duración.
        Si querés cobrar distinto en algún horario (ej. noche o fin de semana),
        agregá una franja.
      </p>

      <section className="mt-6 max-w-2xl rounded-2xl border border-brand-400/25 bg-brand-500/[0.05] p-5">
        <p className="text-sm font-semibold text-white">Precio por hora</p>
        {canEdit ? (
          <form action={guardarPrecioHora} className="mt-3 flex flex-wrap items-center gap-3">
            <input type="hidden" name="slug" value={slug} />
            <MoneyInput name="hourly" defaultValue={Math.round(base / 100)} className="w-44" placeholder="30.000" />
            <span className="text-sm text-slate-400">por hora</span>
            <SubmitButton
              pendingText="Guardando…"
              className="rounded-xl bg-gradient-to-r from-brand-400 to-accent-400 px-4 py-2.5 text-sm font-semibold text-[#06121f]"
            >
              Guardar
            </SubmitButton>
          </form>
        ) : (
          <p className="mt-2 text-2xl font-bold text-white">{formatCents(base)}/h</p>
        )}
        {base > 0 ? (
          <div className="mt-4 grid grid-cols-3 gap-2">
            {DURS.map((m) => (
              <div key={m} className="rounded-xl border border-white/8 bg-surface/60 px-3 py-2.5 text-center">
                <p className="text-xs text-slate-400">{m === 60 ? "1 hora" : m === 90 ? "1 h 30′" : "2 horas"}</p>
                <p className="mt-0.5 font-semibold tabular-nums text-white">{precio(m)}</p>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-xs text-amber-300">
            Todavía no cargaste el precio por hora: los turnos se muestran sin precio.
          </p>
        )}
      </section>

      <h2 className="mt-10 text-lg font-semibold text-white">Franjas con otro precio (opcional)</h2>
      <p className="mt-1 max-w-2xl text-sm text-slate-400">
        Pisan el precio por hora en ese rango. Si un turno cruza de una franja a otra,
        cada parte se cobra con su precio. Una franja de un deporte tiene prioridad sobre la general.
      </p>

      {canEdit && (
        <div className="mt-4 max-w-2xl">
          <TarifaForm slug={slug} sports={sports} crearAction={crearTarifa} />
        </div>
      )}

      <div className="mt-6 max-w-2xl space-y-3">
        {rules.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-white/10 bg-surface/30 px-5 py-8 text-center text-sm text-slate-400">
            Sin franjas: todos los turnos usan el precio por hora. Ej. de franja: de 18:00 a 23:00 $40.000/h.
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
                <ConfirmForm action={borrarTarifa} message="¿Borrar esta franja de precio?">
                  <input type="hidden" name="slug" value={slug} />
                  <input type="hidden" name="id" value={r.id} />
                  <SubmitButton
                    pendingText="Borrando…"
                    className="rounded-lg border border-red-500/20 px-3 py-1.5 text-xs text-red-300 hover:bg-red-500/10"
                    >
                    Borrar
                  </SubmitButton>
                </ConfirmForm>
              )}
            </div>
          ))
        )}
      </div>

    </div>
  );
}
