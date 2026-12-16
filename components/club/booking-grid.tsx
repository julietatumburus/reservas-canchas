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
}: {
  slug: string;
  date: string;
  deposit: ClubDepositCfg;
  isLoggedIn: boolean;
  clubBaseUrl: string;
  courts: Court[];
  slotsByCourt: Record<string, AgendaSlot[]>;
  crearAction: (fd: FormData) => Promise<ReservaResult>;
}) {
  const loginHref = `/ingresar?callbackUrl=${encodeURIComponent(`${clubBaseUrl}?date=${date}`)}`;
  const [sel, setSel] = useState<{ court: Court; slot: AgendaSlot } | null>(null);

  const sinTurnos = courts.every((c) => (slotsByCourt[c.id] ?? []).length === 0);
  if (sinTurnos) {
    return (
      <p className="mt-8 rounded-2xl border border-dashed border-white/10 bg-surface/30 px-5 py-10 text-center text-sm text-slate-400">
        No hay turnos disponibles este día.
      </p>
    );
  }

  return (
    <>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {courts.map((court) => {
          const slots = slotsByCourt[court.id] ?? [];
          if (slots.length === 0) return null;
          return (
            <div
              key={court.id}
              className="rounded-2xl border border-white/8 bg-surface/50 p-4"
            >
              <p className="font-semibold text-white">{court.name}</p>
              <p className="mb-3 text-xs text-slate-400">
                {SPORT_LABEL[court.sport] ?? court.sport}
              </p>
              <div className="space-y-1.5">
                {slots.map((slot) => {
                  if (slot.status !== "free") {
                    return (
                      <div
                        key={slot.start}
                        className="flex items-center justify-between rounded-xl border border-white/8 bg-white/[0.02] px-3 py-2 text-xs text-slate-500"
                      >
                        <span>{slot.start}</span>
                        <span>{slot.status === "closed" ? "Cerrado" : "Ocupado"}</span>
                      </div>
                    );
                  }
                  const inner = (
                    <>
                      <span className="font-medium text-white">{slot.start}</span>
                      <span className="mt-1 flex flex-wrap gap-1">
                        {slot.durations.map((d) => (
                          <span
                            key={d.slotMinutes}
                            className="rounded-md bg-white/5 px-1.5 py-0.5 text-[11px] text-slate-300"
                          >
                            {d.slotMinutes}′
                            {d.priceCents > 0 ? ` · ${formatCents(d.priceCents)}` : ""}
                          </span>
                        ))}
                      </span>
                    </>
                  );
                  const cls =
                    "block w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-left text-xs text-slate-200 transition-colors hover:border-brand-400/40 hover:bg-brand-500/10";
                  return isLoggedIn ? (
                    <button
                      key={slot.start}
                      type="button"
                      onClick={() => setSel({ court, slot })}
                      className={cls}
                    >
                      {inner}
                    </button>
                  ) : (
                    <a key={slot.start} href={loginHref} className={cls}>
                      {inner}
                    </a>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {sel && (
        <ConfirmarModal
          slug={slug}
          date={date}
          court={sel.court}
          slot={sel.slot}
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
}: {
  deposit: ClubDepositCfg;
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
  const [durIdx, setDurIdx] = useState(0);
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
