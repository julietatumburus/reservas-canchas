"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { formatCents } from "@/lib/slots";
import type { AgendaSlot } from "@/lib/availability";
import type { PersonaLite as Persona } from "@/lib/customers";
import { PersonaPicker } from "@/components/panel/persona-picker";
import { SPORT, type Sport } from "@/lib/sports";

type Court = { id: string; name: string; sport?: Sport };
type ReservaResult = { error?: string };
type LiberarResult = { error?: string; aviso?: string } | void;
type CancelarAction = (fd: FormData) => Promise<LiberarResult>;
type BuscarAction = (slug: string, q: string) => Promise<Persona[]>;

export function AgendaGrid({
  slug,
  date,
  canEdit,
  courts,
  slotsByCourt,
  crearAction,
  cancelarAction,
  confirmarPagoAction,
  buscarAction,
  canRefund = false,
}: {
  slug: string;
  date: string;
  canEdit: boolean;
  courts: Court[];
  slotsByCourt: Record<string, AgendaSlot[]>;
  crearAction: (fd: FormData) => Promise<ReservaResult>;
  cancelarAction: CancelarAction;
  confirmarPagoAction: (fd: FormData) => Promise<void> | void;
  buscarAction: BuscarAction;
  canRefund?: boolean;
}) {
  const [sel, setSel] = useState<{ court: Court; slot: AgendaSlot } | null>(null);
  // En el celular se ve una cancha por vez (pestañas); en pantallas grandes, todas.
  const [tab, setTab] = useState(courts[0]?.id);

  return (
    <>
      {courts.length > 1 && (
        <div className="mt-5 -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:hidden">
          {courts.map((c) => {
            const ocupados = (slotsByCourt[c.id] ?? []).filter((x) => x.status === "booked" && (x.bookingId || x.recurringId)).length;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setTab(c.id)}
                className={[
                  "shrink-0 rounded-full border px-4 py-2 text-sm font-medium",
                  tab === c.id
                    ? "border-brand-400/50 bg-brand-500/20 text-white"
                    : "border-white/10 bg-white/[0.03] text-slate-300",
                ].join(" ")}
              >
                {c.sport && <span aria-hidden>{SPORT[c.sport].icon} </span>}
                {c.name}
                {ocupados > 0 && (
                  <span className="ml-1.5 rounded-full bg-white/10 px-1.5 text-[11px] text-slate-200">{ocupados}</span>
                )}
              </button>
            );
          })}
        </div>
      )}
      <div className="mt-4 grid gap-4 sm:mt-6 sm:grid-cols-2 lg:grid-cols-3">
        {courts.map((court) => {
          const slots = slotsByCourt[court.id] ?? [];
          return (
            <div
              key={court.id}
              className={`rounded-2xl border border-white/8 bg-surface/50 p-4 ${
                courts.length > 1 && tab !== court.id ? "hidden sm:block" : ""
              }`}
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <p className="font-semibold text-white">{court.name}</p>
                {court.sport && (
                  <span className={`rounded-md border px-1.5 py-0.5 text-[11px] font-medium ${SPORT[court.sport].chip}`}>
                    {SPORT[court.sport].icon} {SPORT[court.sport].label}
                  </span>
                )}
              </div>
              {slots.length === 0 ? (
                <p className="rounded-xl border border-dashed border-white/10 px-3 py-6 text-center text-xs text-slate-500">
                  Sin horarios este día.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {slots
                    .filter(
                      // Horarios tapados por un turno que ya tiene su propio
                      // recuadro: no se muestran (un recuadro por turno).
                      (slot) =>
                        !(
                          slot.status === "booked" &&
                          !slot.bookingId &&
                          !slot.recurringId &&
                          slot.continuationOf &&
                          slots.some((o) => o.start === slot.continuationOf && o.status === "booked")
                        ),
                    )
                    .map((slot) => (
                    <SlotRow
                      key={slot.start}
                      slot={slot}
                      slug={slug}
                      date={date}
                      canEdit={canEdit}
                      onBook={() => setSel({ court, slot })}
                      cancelarAction={cancelarAction}
                      confirmarPagoAction={confirmarPagoAction}
                      canRefund={canRefund}
                    />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {sel && (
        <NuevaReservaModal
          slug={slug}
          date={date}
          court={sel.court}
          slot={sel.slot}
          crearAction={crearAction}
          buscarAction={buscarAction}
          onClose={() => setSel(null)}
        />
      )}
    </>
  );
}

function SlotRow({
  slot,
  slug,
  date,
  canEdit,
  onBook,
  cancelarAction,
  confirmarPagoAction,
  canRefund,
}: {
  slot: AgendaSlot;
  slug: string;
  date: string;
  canEdit: boolean;
  onBook: () => void;
  cancelarAction: CancelarAction;
  confirmarPagoAction: (fd: FormData) => Promise<void> | void;
  canRefund: boolean;
}) {
  if (slot.status === "closed") {
    return (
      <div className="flex items-center justify-between rounded-xl border border-white/8 bg-white/[0.02] px-3 py-2 text-xs text-slate-500">
        <span>{slot.start}</span>
        <span>Cerrado</span>
      </div>
    );
  }

  if (slot.status === "booked") {
    // Fila tapada por un turno que arrancó antes: discreta, sin acciones.
    if (slot.continuationOf && !slot.bookingId && !slot.recurringId) {
      return (
        <div className="flex items-center gap-2 rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-3 py-1.5 text-[11px] text-slate-500">
          <span className="font-medium text-slate-400">{slot.start}</span>
          <span className="truncate">
            {slot.continuation ? "↳ sigue el turno de" : "ocupado por el turno de"} {slot.continuationOf}
            {slot.label ? ` · ${slot.label}` : ""}
          </span>
        </div>
      );
    }

    const pending = slot.pending;
    const wrapperCls = pending
      ? "border-amber-500/30 bg-amber-500/10"
      : slot.recurring
        ? "border-violet-400/25 bg-violet-500/10"
        : "border-brand-500/20 bg-brand-500/10";
    const chip = "rounded-md px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide";
    const action = "rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors";
    return (
      <div className={`flex flex-col gap-2 rounded-xl border px-3 py-2.5 ${wrapperCls}`}>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-sm font-semibold text-white">
            {slot.start}
            {slot.until && <span className="font-normal text-slate-400"> – {slot.until}</span>}
          </span>
          {slot.recurring && (
            <span className={`${chip} bg-violet-500/20 text-violet-200`}>turno fijo</span>
          )}
          {slot.kind === "CLASS" && (
            <span className={`${chip} bg-accent-500/20 text-accent-300`}>clase</span>
          )}
          {pending && <span className={`${chip} bg-amber-500/20 text-amber-200`}>pendiente</span>}
          {slot.depositPaidCents !== undefined && (
            <span title="Seña cobrada" className={`${chip} bg-emerald-500/20 text-emerald-200`}>
              ✓ seña {formatCents(slot.depositPaidCents)}
            </span>
          )}
        </div>
        <p className="truncate text-sm font-medium text-slate-100">{slot.label ?? "Ocupado"}</p>

        {canEdit && slot.bookingId && (
          <div className="flex flex-wrap items-center gap-1.5">
            {pending && (
              <form action={confirmarPagoAction}>
                <input type="hidden" name="slug" value={slug} />
                <input type="hidden" name="bookingId" value={slot.bookingId} />
                <button
                  type="submit"
                  className={`${action} border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/10`}
                >
                  Confirmar pago
                </button>
              </form>
            )}
            <Link
              href={`/club/${slug}/panel/reservas/${slot.bookingId}/editar`}
              className={`${action} border-white/15 text-slate-200 hover:bg-white/5`}
            >
              Ver / editar
            </Link>
            <LiberarButton
              slug={slug}
              bookingId={slot.bookingId}
              label={`${slot.start}${slot.until ? `–${slot.until}` : ""} · ${slot.label ?? "reserva"}`}
              depositPaidCents={slot.depositPaidCents}
              cancelarAction={cancelarAction}
              canRefund={canRefund}
            />
          </div>
        )}
        {canEdit && slot.recurringId && (
          <div className="flex flex-wrap items-center gap-1.5">
            <Link
              href={
                slot.kind === "CLASS"
                  ? `/club/${slug}/panel/clases/clase/${slot.recurringId}?fecha=${date}`
                  : `/club/${slug}/panel/reservas/fijos/${slot.recurringId}`
              }
              className={`${action} border-white/15 text-slate-200 hover:bg-white/5`}
            >
              {slot.kind === "CLASS" ? "Este día" : "Ver / editar"}
            </Link>
          </div>
        )}
      </div>
    );
  }

  // free
  return (
    <button
      type="button"
      onClick={canEdit ? onBook : undefined}
      disabled={!canEdit}
      className="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-left text-xs text-slate-200 transition-colors enabled:hover:border-brand-400/40 enabled:hover:bg-brand-500/10 disabled:cursor-default"
    >
      <span className="font-medium text-white">{slot.start}</span>
      <span className="mt-1 flex flex-wrap gap-1">
        {slot.durations.map((d) => (
          <span
            key={d.slotMinutes}
            className="rounded-md bg-white/5 px-1.5 py-0.5 text-[11px] text-slate-300"
          >
            {d.slotMinutes}′{d.priceCents > 0 ? ` · ${formatCents(d.priceCents)}` : ""}
          </span>
        ))}
      </span>
    </button>
  );
}

function NuevaReservaModal({
  slug,
  date,
  court,
  slot,
  crearAction,
  buscarAction,
  onClose,
}: {
  slug: string;
  date: string;
  court: Court;
  slot: AgendaSlot;
  crearAction: (fd: FormData) => Promise<ReservaResult>;
  buscarAction: BuscarAction;
  onClose: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [durIdx, setDurIdx] = useState(0);
  const dur = slot.durations[durIdx];
  const [pesos, setPesos] = useState(Math.round(dur.priceCents / 100));
  const [kind, setKind] = useState<"COURT" | "CLASS">("COURT");
  const [classMode, setClassMode] = useState<"PRIVATE" | "GROUP">("PRIVATE");
  const [unitPesos, setUnitPesos] = useState(0);
  const grupal = kind === "CLASS" && classMode === "GROUP";

  function elegirDuracion(idx: number) {
    setDurIdx(idx);
    setPesos(Math.round(slot.durations[idx].priceCents / 100));
  }

  function onSubmit(fd: FormData) {
    setError(null);
    start(async () => {
      const res = await crearAction(fd);
      if (res?.error) setError(res.error);
      else onClose();
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-2xl border border-white/10 bg-bg-soft p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="text-sm font-semibold text-white">
          {kind === "CLASS" ? "Nueva clase" : "Nueva reserva"}
        </p>
        <p className="mt-0.5 text-xs text-slate-400">
          {court.name} · {slot.start}–{dur.end}
        </p>

        <form action={onSubmit} className="mt-4 space-y-3">
          <input type="hidden" name="slug" value={slug} />
          <input type="hidden" name="courtId" value={court.id} />
          <input type="hidden" name="date" value={date} />
          <input type="hidden" name="startMinutes" value={slot.startMinutes} />
          <input type="hidden" name="endMinutes" value={dur.endMinutes} />
          <input type="hidden" name="priceCents" value={Math.round(pesos * 100)} />
          <input type="hidden" name="kind" value={kind} />
          <input type="hidden" name="classMode" value={classMode} />
          <input type="hidden" name="unitPriceCents" value={Math.round(unitPesos * 100)} />

          <Toggle
            value={kind}
            onChange={(v) => setKind(v as "COURT" | "CLASS")}
            options={[
              { value: "COURT", label: "Alquiler" },
              { value: "CLASS", label: "Clase" },
            ]}
          />

          {slot.durations.length > 1 && (
            <div>
              <span className="mb-1.5 block text-xs text-slate-400">Duración</span>
              <div className="flex flex-wrap gap-2">
                {slot.durations.map((d, i) => (
                  <button
                    key={d.slotMinutes}
                    type="button"
                    onClick={() => elegirDuracion(i)}
                    className={[
                      "rounded-lg border px-3 py-2 text-sm",
                      i === durIdx
                        ? "border-brand-400 bg-brand-500/15 text-white"
                        : "border-white/15 text-slate-200 hover:bg-white/5",
                    ].join(" ")}
                  >
                    {d.slotMinutes}′
                  </button>
                ))}
              </div>
            </div>
          )}

          {kind === "CLASS" && (
            <>
              <Toggle
                value={classMode}
                onChange={(v) => setClassMode(v as "PRIVATE" | "GROUP")}
                options={[
                  { value: "PRIVATE", label: "Particular" },
                  { value: "GROUP", label: "Grupal (cupos)" },
                ]}
              />
              <label className="flex flex-col gap-1 text-xs text-slate-400">
                Profesor
                <input name="instructor" placeholder="Nombre del profe" className={inputClass} />
              </label>
            </>
          )}

          {grupal ? (
            <label className="flex flex-col gap-1 text-xs text-slate-400">
              Nombre de la clase
              <input
                name="customerName"
                required
                autoFocus
                placeholder="Ej. Clase grupal intermedios"
                className={inputClass}
              />
            </label>
          ) : (
            <PersonaPicker
              slug={slug}
              search={buscarAction}
              label={kind === "CLASS" ? "Alumno" : "Alumno o jugador"}
              inputClass={inputClass}
            />
          )}

          {grupal ? (
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 text-xs text-slate-400">
                Cupos
                <input
                  type="number"
                  name="capacity"
                  min={2}
                  max={50}
                  defaultValue={4}
                  className={inputClass}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs text-slate-400">
                Precio por alumno ($)
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={unitPesos}
                  onChange={(e) => setUnitPesos(Number(e.target.value))}
                  className={inputClass}
                />
              </label>
              <p className="col-span-2 text-[11px] text-slate-500">
                Los alumnos se anotan después desde &quot;Editar&quot;. El total de la
                clase es la suma de lo que paga cada uno.
              </p>
            </div>
          ) : (
            <>
              <label className="flex flex-col gap-1 text-xs text-slate-400">
                {kind === "CLASS" ? "Precio de la clase ($)" : "Precio ($)"}
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={pesos}
                  onChange={(e) => setPesos(Number(e.target.value))}
                  className={inputClass}
                />
              </label>
            </>
          )}

          {error && <p className="text-xs text-red-300">{error}</p>}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-white/15 px-3 py-2 text-sm text-slate-200 hover:bg-white/5"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={pending}
              className="rounded-lg bg-gradient-to-r from-brand-400 to-accent-400 px-4 py-2 text-sm font-semibold text-[#06121f] disabled:opacity-60"
            >
              {pending ? "Guardando…" : kind === "CLASS" ? "Crear clase" : "Reservar"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function Toggle({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <div className="flex gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={[
            "flex-1 rounded-lg px-3 py-1.5 text-sm",
            o.value === value ? "bg-brand-500/20 text-white" : "text-slate-300 hover:bg-white/5",
          ].join(" ")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const inputClass =
  "w-full rounded-xl border border-white/15 bg-surface px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-brand-400 focus:outline-none";

/**
 * "Liberar" con confirmación. Si el turno tiene seña cobrada, pregunta si se
 * devuelve (por MP si se pagó por MP) antes de liberar.
 */
function LiberarButton({
  slug,
  bookingId,
  label,
  depositPaidCents,
  cancelarAction,
  canRefund,
}: {
  slug: string;
  bookingId: string;
  label: string;
  depositPaidCents?: number;
  cancelarAction: CancelarAction;
  canRefund: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [done, setDone] = useState<string | null>(null);
  const conSena = depositPaidCents !== undefined && depositPaidCents > 0 && canRefund;

  function liberar(devolver: boolean) {
    setError(null);
    const fd = new FormData();
    fd.set("slug", slug);
    fd.set("bookingId", bookingId);
    if (devolver) fd.set("devolver", "1");
    start(async () => {
      const res = await cancelarAction(fd);
      if (res && res.error) {
        setError(res.error);
        return;
      }
      if (res && res.aviso) setDone(res.aviso);
      else setOpen(false);
    });
  }

  const btn =
    "w-full rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-60";

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-lg border border-red-500/25 px-3 py-1.5 text-xs font-medium text-red-300 transition-colors hover:bg-red-500/10"
      >
        Liberar
      </button>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => {
            if (pending) return;
            setDone(null);
            setOpen(false);
          }}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-white/10 bg-bg-soft p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            {done ? (
              <div className="text-center">
                <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-emerald-500/15 text-xl text-emerald-300">
                  ✓
                </span>
                <p className="mt-3 text-sm text-slate-200">{done}</p>
                <button
                  type="button"
                  onClick={() => {
                    setDone(null);
                    setOpen(false);
                  }}
                  className="mt-4 w-full rounded-xl bg-white/10 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/15"
                >
                  Listo
                </button>
              </div>
            ) : (
              <>
            <p className="text-sm font-semibold text-white">¿Liberar este turno?</p>
            <p className="mt-0.5 text-xs text-slate-400">{label}</p>
            <p className="mt-3 text-sm text-slate-300">
              {conSena ? (
                <>
                  Tiene una <b className="text-emerald-300">seña cobrada de {formatCents(depositPaidCents!)}</b>.
                  ¿Se la devolvés al jugador?
                  <span className="mt-1 block text-xs text-slate-400">
                    Regla del club: si cancela con menos de 2 h de anticipación, la seña no se devuelve.
                  </span>
                </>
              ) : (
                "La reserva se cancela y el horario queda libre."
              )}
            </p>

            {error && <p className="mt-3 rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-300">{error}</p>}

            <div className="mt-4 space-y-2">
              {conSena ? (
                <>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => liberar(true)}
                    className={`${btn} bg-emerald-500/90 text-[#04150d] hover:bg-emerald-400`}
                  >
                    {pending ? "Procesando…" : `Liberar y devolver ${formatCents(depositPaidCents!)}`}
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => liberar(false)}
                    className={`${btn} border border-red-500/30 text-red-300 hover:bg-red-500/10`}
                  >
                    Liberar sin devolver la seña
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => liberar(false)}
                  className={`${btn} bg-red-500/90 text-white hover:bg-red-500`}
                >
                  {pending ? "Liberando…" : "Sí, liberar"}
                </button>
              )}
              <button
                type="button"
                disabled={pending}
                onClick={() => setOpen(false)}
                className={`${btn} border border-white/15 text-slate-200 hover:bg-white/5`}
              >
                No, dejarlo como está
              </button>
            </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
