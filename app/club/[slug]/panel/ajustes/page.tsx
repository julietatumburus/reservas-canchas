import { requireClubAccess } from "@/lib/club";
import { formatCents } from "@/lib/slots";
import { PushToggle } from "@/components/panel/push-toggle";
import { actualizarAjustes, desconectarMercadoPago } from "../actions";
import { mpOAuthConfigured, mpTestToken } from "@/lib/mercadopago";
import { SubmitButton } from "@/components/ui/submit-button";

const MP_MSG: Record<string, { ok: boolean; text: string }> = {
  ok: { ok: true, text: "¡Listo! Tu cuenta de MercadoPago quedó conectada." },
  cancelado: { ok: false, text: "Cancelaste la conexión con MercadoPago." },
  error: { ok: false, text: "No pudimos conectar MercadoPago. Probá de nuevo." },
  "no-config": {
    ok: false,
    text: "La plataforma todavía no tiene configurada la app de MercadoPago.",
  },
};

export default async function AjustesPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ mp?: string; guardado?: string }>;
}) {
  const { slug } = await params;
  const { club, role, isSuperadmin } = await requireClubAccess(slug);
  const canEdit = isSuperadmin || role === "OWNER" || role === "ADMIN";
  const sp = await searchParams;
  const mpMsg = MP_MSG[sp.mp ?? ""];
  const guardado = sp.guardado === "1";
  const mpConnected = !!club.mpAccessToken;
  const mpTestMode = !mpConnected && !!mpTestToken();

  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight text-white">Ajustes</h1>
      <p className="mt-1 text-sm text-slate-400">
        Configuración de reservas del club.
      </p>

      {guardado && (
        <p className="mt-4 max-w-md rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
          Cambios guardados.
        </p>
      )}

      {mpMsg && (
        <p
          className={[
            "mt-4 max-w-md rounded-xl border px-4 py-3 text-sm",
            mpMsg.ok
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
              : "border-amber-500/30 bg-amber-500/10 text-amber-200",
          ].join(" ")}
        >
          {mpMsg.text}
        </p>
      )}

      <div className="mt-6 max-w-md rounded-2xl border border-white/8 bg-surface/50 p-5">
        <p className="text-sm font-semibold text-white">Notificaciones de reservas</p>
        <p className="mt-1 mb-3 text-xs text-slate-400">
          Recibí un aviso en el celular o la compu cada vez que entra una reserva
          confirmada. Se activa por dispositivo. Además llega un mail a los dueños y
          admins del club.
        </p>
        <PushToggle />
      </div>

      {club.mpEnabled && (
        <div className="mt-6 max-w-md rounded-2xl border border-white/8 bg-surface/50 p-5">
          <p className="text-sm font-semibold text-white">Cuenta de MercadoPago</p>
          <p className="mt-1 text-xs text-slate-400">
            Las señas se cobran en tu propia cuenta de MercadoPago y la reserva se
            confirma sola cuando el pago se aprueba.
          </p>
          {mpTestMode && (
            <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              Modo prueba: los cobros usan la cuenta de prueba de la plataforma
              (MP_TEST_ACCESS_TOKEN). No se mueve plata real. Conectá tu cuenta
              para cobrar de verdad.
            </p>
          )}
          {mpConnected ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <span className="rounded-lg bg-emerald-500/15 px-3 py-1.5 text-sm text-emerald-200">
                Conectada{club.mpUserId ? ` · cuenta ${club.mpUserId}` : ""}
              </span>
              {canEdit && (
                <form action={desconectarMercadoPago}>
                  <input type="hidden" name="slug" value={slug} />
                  <SubmitButton
                    pendingText="Desconectando…"
                    className="rounded-lg border border-red-500/20 px-3 py-1.5 text-xs text-red-300 hover:bg-red-500/10"
                    >
                    Desconectar
                  </SubmitButton>
                </form>
              )}
            </div>
          ) : canEdit && mpOAuthConfigured() ? (
            <a
              href={`/api/mp/oauth/connect?slug=${encodeURIComponent(slug)}`}
              className="mt-3 inline-flex rounded-xl bg-[#009ee3] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0089c7]"
            >
              Conectar MercadoPago
            </a>
          ) : (
            <p className="mt-3 text-xs text-amber-200">
              {mpOAuthConfigured()
                ? "Sin conectar."
                : "La plataforma todavía no configuró la app de MercadoPago (MP_CLIENT_ID / MP_CLIENT_SECRET)."}
            </p>
          )}
        </div>
      )}

      <form
        action={actualizarAjustes}
        className="mt-6 max-w-md space-y-4 rounded-2xl border border-white/8 bg-surface/50 p-5"
      >
        <input type="hidden" name="slug" value={slug} />

        <label className="block">
          <span className="text-sm font-semibold text-white">
            Anticipación máxima de reserva
          </span>
          <p className="mt-1 text-xs text-slate-400">
            Hasta cuántos días en el futuro puede reservar un jugador.
          </p>
          <div className="mt-3 flex items-center gap-2">
            <input
              type="number"
              name="bookingWindowDays"
              min={1}
              max={365}
              defaultValue={club.bookingWindowDays}
              disabled={!canEdit}
              className={inputClass + " w-28"}
            />
            <span className="text-sm text-slate-400">días</span>
          </div>
        </label>

        <div className="border-t border-white/8 pt-4">
          <span className="text-sm font-semibold text-white">
            Seña (cobro por MercadoPago)
          </span>
          <p className="mt-2 rounded-lg bg-white/5 px-3 py-2 text-xs text-slate-200">
            Configuración actual:{" "}
            <strong>
              {club.depositMode === "FIXED"
                ? `monto fijo de ${formatCents(club.depositAmountCents)}`
                : club.depositMode === "PERCENT"
                  ? `${club.depositPercent}% del precio del turno`
                  : "sin seña"}
            </strong>
          </p>
          <p className="mt-1 text-xs text-slate-400">
            El jugador paga la seña al reservar. El turno queda confirmado cuando
            MercadoPago aprueba el pago.
          </p>

          <label className="mt-3 block text-xs text-slate-400">
            Modo
            <select
              name="depositMode"
              defaultValue={club.depositMode}
              disabled={!canEdit}
              className={inputClass + " mt-1"}
            >
              <option value="NONE">Sin seña (turno confirmado al instante)</option>
              <option value="PERCENT">Porcentaje del precio</option>
              <option value="FIXED">Monto fijo</option>
            </select>
          </label>

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="block text-xs text-slate-400">
              Porcentaje (%)
              <input
                type="number"
                name="depositPercent"
                min={0}
                max={100}
                step={1}
                defaultValue={club.depositPercent}
                disabled={!canEdit}
                className={inputClass + " mt-1"}
              />
              <span className="mt-1 block text-[11px] text-slate-500">
                Solo se usa si el modo es &quot;Porcentaje&quot;.
              </span>
            </label>

            <label className="block text-xs text-slate-400">
              Monto fijo ($)
              <input
                type="number"
                name="depositAmount"
                min={0}
                step={1}
                defaultValue={Math.round((club.depositAmountCents || 0) / 100)}
                disabled={!canEdit}
                className={inputClass + " mt-1"}
              />
              <span className="mt-1 block text-[11px] text-slate-500">
                Solo se usa si el modo es &quot;Monto fijo&quot;.
              </span>
            </label>
          </div>

          {club.mpEnabled ? (
            <>
              <input type="hidden" name="mpSection" value="1" />
              <label className="mt-3 flex items-start gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  name="mpAllowCredit"
                  defaultChecked={club.mpAllowCredit}
                  disabled={!canEdit}
                  className="mt-0.5 accent-brand-400"
                />
                <span>
                  Aceptar tarjeta de crédito
                  <span className="block text-[11px] text-slate-500">
                    Es el medio con más comisión. Apagado, el jugador paga con
                    dinero en cuenta o débito. Rapipago / Pago Fácil nunca se
                    ofrecen (tardan días en acreditarse).
                  </span>
                </span>
              </label>
            </>
          ) : (
            <p className="mt-3 text-[11px] text-slate-500">
              MercadoPago no está habilitado para este club. Pedí al administrador
              de la plataforma que lo active.
            </p>
          )}

          <label className="mt-3 block text-xs text-slate-400">
            Tiempo para pagar la seña (min)
            <input
              type="number"
              name="proofWindowMinutes"
              min={5}
              max={120}
              step={1}
              defaultValue={club.proofWindowMinutes}
              disabled={!canEdit}
              className={inputClass + " mt-1 w-28"}
            />
            <span className="mt-1 block text-[11px] text-slate-500">
              Si no paga (o no manda el comprobante) en ese tiempo, el turno se
              libera solo.
            </span>
          </label>
        </div>

        {club.whatsappEnabled && (
          <div className="border-t border-white/8 pt-4">
            <span className="text-sm font-semibold text-white">
              Cobro por WhatsApp (transferencia)
            </span>
            <p className="mt-1 text-xs text-slate-400">
              El jugador reserva y te envía el comprobante de transferencia por
              WhatsApp. Vos confirmás el pago manualmente desde la agenda.
            </p>

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="block text-xs text-slate-400">
                Tu WhatsApp
                <input
                  name="whatsappPhone"
                  type="tel"
                  placeholder="+54 9 11 5555 5555"
                  defaultValue={club.whatsappPhone ?? ""}
                  disabled={!canEdit}
                  className={inputClass + " mt-1"}
                />
                <span className="mt-1 block text-[11px] text-slate-500">
                  Formato internacional, sin espacios opcional.
                </span>
              </label>


            </div>
          </div>
        )}

        {canEdit && (
          <SubmitButton
            pendingText="Guardando…"
            className="rounded-xl bg-gradient-to-r from-brand-400 to-accent-400 px-5 py-2.5 text-sm font-semibold text-[#06121f]"
            >
            Guardar
          </SubmitButton>
        )}
      </form>
    </div>
  );
}

const inputClass =
  "rounded-xl border border-white/15 bg-surface px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-brand-400 focus:outline-none disabled:opacity-60";
