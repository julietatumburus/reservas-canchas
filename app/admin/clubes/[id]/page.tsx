import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSuperadmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { clubUrl } from "@/lib/tenant";
import { StatusBadge } from "@/components/admin/status-badge";
import {
  asignarMiembro,
  quitarMiembro,
  reenviarInvitacion,
  cambiarEstadoSuscripcion,
  cambiarMediosPago,
  editarDatosClub,
} from "../../actions";
import { SubmitButton } from "@/components/ui/submit-button";
import { ConfirmForm } from "@/components/ui/confirm-form";

const ROLE_LABEL: Record<string, string> = {
  OWNER: "Dueño",
  ADMIN: "Admin",
  STAFF: "Empleado",
};

export default async function ClubDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ creado?: string; invitado?: string; mail?: string; error?: string; guardado?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  await requireSuperadmin();

  const club = await prisma.club.findUnique({
    where: { id },
    include: {
      memberships: {
        include: { user: { include: { _count: { select: { accounts: true } } } } },
        orderBy: { createdAt: "asc" },
      },
      _count: { select: { courts: true } },
    },
  });
  if (!club) notFound();

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin" className="text-sm text-slate-400 hover:text-white">
          ← Clubes
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold tracking-tight text-white">
            {club.name}
          </h1>
          <StatusBadge status={club.subscriptionStatus} />
        </div>
        <a
          href={clubUrl(club.slug)}
          target="_blank"
          rel="noreferrer"
          className="text-sm text-brand-300 hover:underline"
        >
          {clubUrl(club.slug)}
        </a>
        <p className="mt-1 text-sm text-slate-400">{club._count.courts} cancha(s)</p>
      </div>

      {(sp.creado || sp.invitado) && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-100">
          {sp.creado && <p>✓ Club creado.</p>}
          {sp.invitado && sp.mail === "1" && <p>✓ Invitación enviada por mail a {sp.invitado}.</p>}
          {sp.invitado && sp.mail === "0" && (
            <p className="text-amber-200">
              Se agregó a {sp.invitado}, pero el mail no salió (revisá Resend). Pasale el link: /registrarse con ese email.
            </p>
          )}
          {sp.invitado && !sp.mail && <p>✓ {sp.invitado} agregado (sin mail).</p>}
        </div>
      )}
      {sp.error === "superadmin" && (
        <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
          Ese email es de un superadmin: no necesita membresía, ya ve todos los clubes.
        </p>
      )}
      {sp.error === "email" && (
        <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
          El email no es válido.
        </p>
      )}

      {sp.guardado && (
        <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-100">
          ✓ Datos del club guardados.
        </p>
      )}
      {sp.error === "nombre" && (
        <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
          El nombre tiene que tener al menos 2 letras.
        </p>
      )}

      {/* Datos del club */}
      <section className="rounded-2xl border border-white/8 bg-surface/50 p-5">
        <p className="text-sm font-semibold text-white">Datos del club</p>
        <p className="mt-1 text-xs text-slate-400">
          El nombre se ve en la página de reservas, el panel y los mails. El link del club
          ({club.slug}) no cambia.
        </p>
        <form action={editarDatosClub} className="mt-4 grid gap-3 sm:grid-cols-2">
          <input type="hidden" name="clubId" value={club.id} />
          <label className="block text-xs text-slate-400 sm:col-span-2">
            Nombre
            <input name="name" required minLength={2} maxLength={80} defaultValue={club.name} className={inputClass + " mt-1 w-full"} />
          </label>
          <label className="block text-xs text-slate-400">
            Dirección (opcional)
            <input name="address" maxLength={120} defaultValue={club.address ?? ""} className={inputClass + " mt-1 w-full"} />
          </label>
          <label className="block text-xs text-slate-400">
            Ciudad (opcional)
            <input name="city" maxLength={60} defaultValue={club.city ?? ""} className={inputClass + " mt-1 w-full"} />
          </label>
          <label className="block text-xs text-slate-400">
            Teléfono (opcional)
            <input name="phone" type="tel" maxLength={30} defaultValue={club.phone ?? ""} className={inputClass + " mt-1 w-full"} />
          </label>
          <div className="flex items-end">
            <SubmitButton
              pendingText="Guardando…"
              className="rounded-lg bg-gradient-to-r from-brand-400 to-accent-400 px-4 py-2 text-sm font-semibold text-[#06121f]"
            >
              Guardar datos
            </SubmitButton>
          </div>
        </form>
      </section>

      {/* Suscripción */}
      <section className="rounded-2xl border border-white/8 bg-surface/50 p-5">
        <p className="text-sm font-semibold text-white">Suscripción</p>
        <form action={cambiarEstadoSuscripcion} className="mt-3 flex flex-wrap items-center gap-2">
          <input type="hidden" name="clubId" value={club.id} />
          <select
            name="status"
            defaultValue={club.subscriptionStatus}
            className={inputClass}
          >
            <option value="TRIALING">Prueba</option>
            <option value="ACTIVE">Activa</option>
            <option value="PAST_DUE">Vencida</option>
            <option value="CANCELLED">Cancelada</option>
          </select>
          <SubmitButton
            pendingText="Guardando…"
            className="rounded-lg bg-gradient-to-r from-brand-400 to-accent-400 px-4 py-2 text-sm font-semibold text-[#06121f]"
            >
            Guardar
          </SubmitButton>
        </form>
      </section>

      {/* Medios de pago */}
      <section className="rounded-2xl border border-white/8 bg-surface/50 p-5">
        <p className="text-sm font-semibold text-white">Medios de pago</p>
        <p className="mt-1 text-xs text-slate-400">
          Qué opciones tiene disponibles este club para cobrar la seña.
        </p>
        <form action={cambiarMediosPago} className="mt-4 space-y-3">
          <input type="hidden" name="clubId" value={club.id} />
          <label className="flex items-center gap-2 text-sm text-slate-200">
            <input
              type="checkbox"
              name="mpEnabled"
              defaultChecked={club.mpEnabled}
              className="accent-brand-400"
            />
            MercadoPago (cobro online)
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-200">
            <input
              type="checkbox"
              name="whatsappEnabled"
              defaultChecked={club.whatsappEnabled}
              className="accent-brand-400"
            />
            WhatsApp (jugador envía comprobante de transferencia)
          </label>
          <SubmitButton
            pendingText="Guardando…"
            className="rounded-lg bg-gradient-to-r from-brand-400 to-accent-400 px-4 py-2 text-sm font-semibold text-[#06121f]"
            >
            Guardar
          </SubmitButton>
        </form>
      </section>

      {/* Membresías */}
      <section className="rounded-2xl border border-white/8 bg-surface/50 p-5">
        <p className="text-sm font-semibold text-white">Membresías</p>

        <div className="mt-3 space-y-2">
          {club.memberships.map((m) => (
            <div
              key={m.id}
              className="flex items-center justify-between rounded-xl border border-white/8 bg-white/[0.02] px-4 py-2.5"
            >
              <div>
                <p className="text-sm text-white">{m.user.email}</p>
                <p className="text-xs text-slate-400">
                  {m.user.role === "SUPERADMIN" ? (
                    <span className="text-amber-300">
                      Superadmin · esta membresía sobra (ya ves todos los clubes): quitala
                    </span>
                  ) : (
                    ROLE_LABEL[m.role] ?? m.role
                  )}
                  {m.user.role !== "SUPERADMIN" && !m.user.passwordHash && m.user._count.accounts === 0 && (
                    <span className="ml-2 text-amber-300">· invitación pendiente (todavía no creó la cuenta)</span>
                  )}
                </p>
              </div>
              <div className="flex gap-2">
              {m.user.role !== "SUPERADMIN" && (
              <form action={reenviarInvitacion}>
                <input type="hidden" name="clubId" value={club.id} />
                <input type="hidden" name="membershipId" value={m.id} />
                <SubmitButton
                  pendingText="Enviando…"
                  className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/5"
                >
                  Reenviar invitación
                </SubmitButton>
              </form>
              )}
              <ConfirmForm action={quitarMiembro} message="¿Quitar a esta persona del club?">
                <input type="hidden" name="clubId" value={club.id} />
                <input type="hidden" name="membershipId" value={m.id} />
                <SubmitButton
                  pendingText="Quitando…"
                  className="rounded-lg border border-red-500/20 px-3 py-1.5 text-xs text-red-300 hover:bg-red-500/10"
                  >
                  Quitar
                </SubmitButton>
              </ConfirmForm>
              </div>
            </div>
          ))}
          {club.memberships.length === 0 && (
            <p className="text-sm text-slate-400">Sin miembros.</p>
          )}
        </div>

        <form action={asignarMiembro} className="mt-4 flex flex-wrap items-end gap-2">
          <input type="hidden" name="clubId" value={club.id} />
          <input
            name="email"
            type="email"
            required
            placeholder="email@persona.com"
            className={`${inputClass} flex-1`}
          />
          <select name="role" defaultValue="ADMIN" className={inputClass}>
            <option value="OWNER">Dueño</option>
            <option value="ADMIN">Admin</option>
            <option value="STAFF">Empleado</option>
          </select>
          <SubmitButton
            pendingText="Agregando…"
            className="rounded-lg border border-white/15 bg-white/5 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10"
            >
            Agregar e invitar
          </SubmitButton>
          <label className="flex w-full items-center gap-2 text-xs text-slate-400">
            <input type="checkbox" name="enviar" defaultChecked className="accent-brand-400" />
            Enviarle la invitación por mail
          </label>
        </form>
      </section>
    </div>
  );
}

const inputClass =
  "rounded-xl border border-white/15 bg-surface px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-brand-400 focus:outline-none";
