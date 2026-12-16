"use client";

import { useEffect, useState, useTransition } from "react";
import { computeDeposit, type ClubDepositCfg } from "@/lib/deposit";
import { formatCents } from "@/lib/slots";
import type { AgendaSlot } from "@/lib/availability";

const SPORT_LABEL: Record<string, string> = {
  PADEL: "Padel",
  TENIS: "Tenis",
  FUTBOL: "Fútbol",
  OTRO: "Otro",
};

type Court = { id: string; name: string; sport: string };
type ReservaResult = {
  error?: string;
  redirectUrl?: string;
  whatsappLink?: string;
  deadlineISO?: string;
};

export function BookingGrid({
  slug,
  date,
  isLoggedIn,
  clubBaseUrl,
  courts,
  slotsByCourt,
  crearAction,
  deposit,
  minStartMinutes = -1,
}: {
  slug: string;
  date: string;
  deposit: ClubDepositCfg;
  isLoggedIn: boolean;
  clubBaseUrl: string;
  courts: Court[];
  slotsByCourt: Record<string, AgendaSlot[]>;
  crearAction: (fd: FormData) => Promise<ReservaResult>;
  /** Hoy: los turnos que ya empezaron no se ofrecen. */
  minStartMinutes?: number;
}) {
  const loginHref = `/ingresar?callbackUrl=${encodeURIComponent(`${clubBaseUrl}?date=${date}`)}`;

  // Duraciones que existen ese día (60 / 90 / 120…).
  const allDurations = [
    ...new Set(
      courts.flatMap((c) =>
        (slotsByCourt[c.id] ?? []).flatMap((s) =>
          s.status === "free" ? s.durations.map((d) => d.slotMinutes) : [],
        ),
      ),
    ),
  ].sort((a, b) => a - b);
  const [durPick, setDurPick] = useState<number | null>(null);
  const duracion =
    durPick && allDurations.includes(durPick)
      ? durPick
      : allDurations.includes(90)
        ? 90
        : (allDurations[0] ?? 60);

  // Horario -> canchas libres para esa duración.
  type Opcion = { court: Court; slot: AgendaSlot; priceCents: number };
  const porHora = new Map<number, { start: string; opciones: Opcion[] }>();
  for (const court of courts) {
    for (const slot of slotsByCourt[court.id] ?? []) {
      if (slot.startMinutes <= minStartMinutes) continue;
      const entry = porHora.get(slot.startMinutes) ?? { start: slot.start, opciones: [] };
      const d = slot.status === "free" ? slot.durations.find((x) => x.slotMinutes === duracion) : undefined;
      if (d) entry.opciones.push({ court, slot, priceCents: d.priceCents });
      porHora.set(slot.startMinutes, entry);
    }
  }
  const horas = [...porHora.entries()].sort((a, b) => a[0] - b[0]);

  const [hora, setHora] = useState<number | null>(null);
  const [sel, setSel] = useState<{ court: Court; slot: AgendaSlot } | null>(null);
  const elegida = hora !== null ? porHora.get(hora) : undefined;

  if (horas.every(([, h]) => h.opciones.length === 0) && allDurations.length === 0) {
    return (
      <p className="mt-8 rounded-2xl border border-dashed border-white/10 bg-surface/30 px-5 py-10 text-center text-sm text-slate-400">
        No hay turnos libres este día. Probá con otra fecha.
      </p>
    );
  }

  const minPrecio = (ops: Opcion[]) => Math.min(...ops.map((o) => o.priceCents));
  const durLabel = (m: number) => (m === 60 ? "1 hora" : m === 90 ? "1 h 30" : m === 120 ? "2 horas" : `${m}′`);

  return (
    <>
      {/* Paso 2: cuánto querés jugar */}
      {allDurations.length > 1 && (
        <div className="mt-6">
          <p className="text-sm font-semibold text-white">¿Cuánto querés jugar?</p>
          <div className="mt-2 grid grid-cols-3 gap-2 sm:max-w-md">
            {allDurations.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setDurPick(m);
                  setHora(null);
                }}
                className={[
                  "rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors",
                  m === duracion
                    ? "border-accent-400 bg-accent-400/15 text-white"
                    : "border-white/12 bg-surface/50 text-slate-300 hover:bg-white/5",
                ].join(" ")}
              >
                {durLabel(m)}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Paso 3: horario */}
      <div className="mt-6">
        <p className="text-sm font-semibold text-white">Elegí el horario</p>
        <p className="text-xs text-slate-400">Tocá un horario para ver las canchas libres.</p>
        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
          {horas.map(([min, h]) => {
            const libres = h.opciones.length;
            if (libres === 0) {
              return (
                <div
                  key={min}
                  className="rounded-2xl border border-white/5 bg-white/[0.015] px-3 py-3.5 text-center"
                >
                  <p className="text-2xl font-bold tabular-nums text-slate-600 line-through decoration-1">
                    {h.start}
                  </p>
                  <p className="mt-1 text-xs text-slate-600">Completo</p>
                </div>
              );
            }
            const precio = minPrecio(h.opciones);
            return (
              <button
                key={min}
                type="button"
                onClick={() => setHora(min)}
                className="rounded-2xl border border-brand-400/25 bg-brand-500/[0.07] px-3 py-3.5 text-center transition-all hover:border-accent-400/60 hover:bg-brand-500/15 active:scale-[0.98]"
              >
                <p className="text-2xl font-bold tabular-nums text-white">{h.start}</p>
                <p className="mt-1 flex items-center justify-center gap-1.5 text-xs text-slate-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-accent-400" />
                  {libres} {libres === 1 ? "cancha" : "canchas"}
                </p>
                {precio > 0 && (
                  <p className="mt-0.5 text-[11px] tabular-nums text-slate-400">
                    {h.opciones.some((o) => o.priceCents !== precio) ? "desde " : ""}
                    {formatCents(precio)}
                  </p>
                )}
              </button>
            );
          })}
        </div>
        {horas.length === 0 && (
          <p className="mt-3 rounded-2xl border border-dashed border-white/10 px-5 py-8 text-center text-sm text-slate-400">
            No quedan horarios para hoy. Probá con otro día.
          </p>
        )}
      </div>

      {/* Canchas libres del horario elegido */}
      {elegida && hora !== null && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-black/60 sm:items-center sm:p-4"
          onClick={() => setHora(null)}
        >
          <div
            className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-white/10 bg-bg-soft p-5 pb-8 shadow-2xl sm:rounded-3xl sm:pb-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/15 sm:hidden" />
            <p className="text-xs uppercase tracking-wider text-slate-400">Canchas libres</p>
            <p className="text-xl font-bold text-white">
              {elegida.start} · {durLabel(duracion)}
            </p>
            <div className="mt-4 space-y-2">
              {elegida.opciones.map((o) => {
                const content = (
                  <>
                    <span>
                      <span className="block font-semibold text-white">{o.court.name}</span>
                      <span className="block text-xs text-slate-400">
                        {SPORT_LABEL[o.court.sport] ?? o.court.sport}
                      </span>
                    </span>
                    <span className="flex items-center gap-3">
                      {o.priceCents > 0 && (
                        <span className="font-semibold tabular-nums text-accent-300">
                          {formatCents(o.priceCents)}
                        </span>
                      )}
                      <span className="rounded-lg bg-gradient-to-r from-brand-400 to-accent-400 px-3 py-1.5 text-xs font-bold text-[#06121f]">
                        Reservar
                      </span>
                    </span>
                  </>
                );
                const cls =
                  "flex w-full items-center justify-between gap-3 rounded-2xl border border-white/10 bg-surface/60 px-4 py-3.5 text-left transition-colors hover:border-accent-400/50";
                return isLoggedIn ? (
                  <button
                    key={o.court.id}
                    type="button"
                    onClick={() => {
                      setSel({ court: o.court, slot: o.slot });
                      setHora(null);
                    }}
                    className={cls}
                  >
                    {content}
                  </button>
                ) : (
                  <a key={o.court.id} href={loginHref} className={cls}>
                    {content}
                  </a>
                );
              })}
            </div>
            {!isLoggedIn && (
              <p className="mt-3 text-center text-xs text-slate-400">
                Para reservar te pedimos que ingreses (es gratis y rápido).
              </p>
            )}
            <button
              type="button"
              onClick={() => setHora(null)}
              className="mt-4 w-full rounded-xl border border-white/15 px-4 py-2.5 text-sm text-slate-200 hover:bg-white/5"
            >
              Volver
            </button>
          </div>
        </div>
      )}

      {sel && (
        <ConfirmarModal
          slug={slug}
          date={date}
          court={sel.court}
          slot={sel.slot}
          initialMinutes={duracion}
          crearAction={crearAction}
          deposit={deposit}
          onClose={() => setSel(null)}
        />
      )}
    </>
  );
}

function ConfirmarModal({
  slug,
  date,
  court,
  slot,
  crearAction,
  onClose,
  deposit,
  initialMinutes,
}: {
  deposit: ClubDepositCfg;
  initialMinutes?: number;
  slug: string;
  date: string;
  court: Court;
  slot: AgendaSlot;
  crearAction: (fd: FormData) => Promise<ReservaResult>;
  onClose: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [waState, setWaState] = useState<{ link: string; deadline: Date } | null>(
    null,
  );
  const [pending, start] = useTransition();
  const [durIdx, setDurIdx] = useState(() =>
    Math.max(0, slot.durations.findIndex((d) => d.slotMinutes === initialMinutes)),
  );
  const dur = slot.durations[durIdx];
  const senia = computeDeposit(dur.priceCents, deposit);

  function onSubmit(fd: FormData) {
    setError(null);
    start(async () => {
      const res = await crearAction(fd);
      if (res?.error) {
        setError(res.error);
      } else if (res?.redirectUrl) {
        // Seña con MercadoPago: el jugador va al checkout.
        window.location.href = res.redirectUrl;
      } else if (res?.whatsappLink && res?.deadlineISO) {
        setWaState({ link: res.whatsappLink, deadline: new Date(res.deadlineISO) });
      } else {
        setDone(true);
      }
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
        {waState ? (
          <WhatsappPrompt
            court={court}
            slot={slot}
            dur={dur}
            link={waState.link}
            deadline={waState.deadline}
            onClose={onClose}
          />
        ) : done ? (
          <div className="text-center">
            <p className="text-base font-semibold text-white">¡Turno reservado!</p>
            <p className="mt-1 text-sm text-slate-400">
              {court.name} · {slot.start}–{dur.end}
            </p>
            <button
              onClick={onClose}
              className="mt-4 w-full rounded-xl bg-gradient-to-r from-brand-400 to-accent-400 px-4 py-2.5 text-sm font-semibold text-[#06121f]"
            >
              Listo
            </button>
          </div>
        ) : (
          <>
            <p className="text-sm font-semibold text-white">Confirmar reserva</p>
            <p className="mt-2 text-sm text-slate-300">
              {court.name}
              <br />
              {slot.start}–{dur.end}
              {dur.priceCents > 0 ? (
                <>
                  {" · "}
                  <span className="text-brand-200">{formatCents(dur.priceCents)}</span>
                </>
              ) : null}
            </p>

            {slot.durations.length > 1 && (
              <div className="mt-4">
                <span className="mb-1.5 block text-xs text-slate-400">Duración</span>
                <div className="flex flex-wrap gap-2">
                  {slot.durations.map((d, i) => (
                    <button
                      key={d.slotMinutes}
                      type="button"
                      onClick={() => setDurIdx(i)}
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

            <p
              className={[
                "mt-4 rounded-xl border px-3 py-2 text-sm",
                senia > 0
                  ? "border-amber-500/30 bg-amber-500/10 text-amber-100"
                  : "border-white/10 bg-white/[0.03] text-slate-300",
              ].join(" ")}
            >
              {senia > 0 ? (
                <>
                  Seña a pagar ahora: <strong>{formatCents(senia)}</strong>
                  <span className="block text-xs text-amber-200/80">
                    El turno queda confirmado cuando se acredita el pago.
                  </span>
                </>
              ) : (
                "Sin seña: el turno queda confirmado al instante."
              )}
            </p>

            {error && <p className="mt-3 text-xs text-red-300">{error}</p>}

            <form action={onSubmit} className="mt-4 flex justify-end gap-2">
              <input type="hidden" name="slug" value={slug} />
              <input type="hidden" name="courtId" value={court.id} />
              <input type="hidden" name="date" value={date} />
              <input type="hidden" name="startMinutes" value={slot.startMinutes} />
              <input type="hidden" name="endMinutes" value={dur.endMinutes} />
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
                {pending ? "Reservando…" : senia > 0 ? `Pagar seña ${formatCents(senia)}` : "Confirmar"}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

function WhatsappPrompt({
  court,
  slot,
  dur,
  link,
  deadline,
  onClose,
}: {
  court: Court;
  slot: AgendaSlot;
  dur: AgendaSlot["durations"][number];
  link: string;
  deadline: Date;
  onClose: () => void;
}) {
  const [remaining, setRemaining] = useState(() => deadline.getTime() - Date.now());

  useEffect(() => {
    const id = setInterval(() => setRemaining(deadline.getTime() - Date.now()), 1000);
    return () => clearInterval(id);
  }, [deadline]);

  const expired = remaining <= 0;
  const mm = Math.max(0, Math.floor(remaining / 60_000));
  const ss = Math.max(0, Math.floor((remaining % 60_000) / 1000));

  return (
    <div className="text-center">
      <p className="text-base font-semibold text-white">¡Turno reservado!</p>
      <p className="mt-1 text-sm text-slate-400">
        {court.name} · {slot.start}–{dur.end}
      </p>

      {expired ? (
        <p className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          Se venció el tiempo para enviar el comprobante. El turno se va a
          liberar.
        </p>
      ) : (
        <>
          <p className="mt-4 rounded-xl border border-brand-500/20 bg-brand-500/10 px-4 py-3 text-sm text-brand-100">
            Envianos el <b>comprobante de transferencia</b> por WhatsApp en los
            próximos{" "}
            <b>
              {String(mm).padStart(2, "0")}:{String(ss).padStart(2, "0")}
            </b>{" "}
            min. El club confirma el pago al recibirlo.
          </p>
          <a
            href={link}
            target="_blank"
            rel="noreferrer"
            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 py-3 text-sm font-semibold text-[#0a3a1a]"
          >
            Abrir WhatsApp
          </a>
        </>
      )}

      <button
        onClick={onClose}
        className="mt-3 w-full rounded-xl border border-white/15 px-4 py-2.5 text-sm font-semibold text-slate-200 hover:bg-white/5"
      >
        Cerrar
      </button>
    </div>
  );
}
