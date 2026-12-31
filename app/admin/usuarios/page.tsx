import Link from "next/link";
import { requireSuperadmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { SubmitButton } from "@/components/ui/submit-button";
import type { Prisma } from "@/lib/generated/prisma/client";
import {
  suplantarUsuario,
  bloquearUsuario,
  desbloquearUsuario,
  eliminarUsuario,
} from "../user-actions";

const ERRORS: Record<string, string> = {
  "no-existe": "Ese usuario ya no existe.",
  "no-superadmin": "No se puede hacer eso sobre un superadmin ni sobre vos mismo.",
  bloqueado: "El usuario está bloqueado: desbloquealo para entrar como él.",
  "ya-suplantando": "Ya estás suplantando a alguien. Volvé a tu cuenta primero.",
  "no-se-pudo": "No se pudo iniciar la suplantación.",
  confirmar: "Para eliminar escribí el email exacto del usuario.",
  "es-duenio": "Es dueño de un club: reasigná o quitá la membresía en Clubes antes de eliminarlo.",
};

const FILTROS = {
  todos: "Todos",
  clubes: "Staff de clubes",
  jugadores: "Jugadores",
  bloqueados: "Bloqueados",
  nuevos: "Últimos 7 días",
} as const;
type Filtro = keyof typeof FILTROS;

function haceDias(n: number): Date {
  return new Date(Date.now() - n * 864e5);
}

const fmt = (d: Date) =>
  new Intl.DateTimeFormat("es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(d);

export default async function AdminUsuariosPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; f?: string; error?: string; ok?: string }>;
}) {
  const me = await requireSuperadmin();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 100);
  const f: Filtro = sp.f && sp.f in FILTROS ? (sp.f as Filtro) : "todos";

  const where: Prisma.UserWhereInput = {
    ...(q
      ? {
          OR: [
            { email: { contains: q, mode: "insensitive" } },
            { name: { contains: q, mode: "insensitive" } },
            { phone: { contains: q } },
          ],
        }
      : {}),
    ...(f === "clubes" ? { memberships: { some: {} } } : {}),
    ...(f === "jugadores" ? { memberships: { none: {} }, role: "USER" } : {}),
    ...(f === "bloqueados" ? { blockedAt: { not: null } } : {}),
    ...(f === "nuevos" ? { createdAt: { gte: haceDias(7) } } : {}),
  };

  const [users, total, logs] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        memberships: { include: { club: { select: { id: true, name: true } } } },
        accounts: { select: { provider: true } },
        _count: { select: { bookings: true } },
      },
    }),
    prisma.user.count(),
    prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 15 }),
  ]);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Usuarios</h1>
          <p className="mt-1 text-sm text-slate-400">
            {total} usuario(s) en la plataforma · mostrando {users.length}
          </p>
        </div>
        <form className="flex gap-2" action="/admin/usuarios">
          {f !== "todos" && <input type="hidden" name="f" value={f} />}
          <input
            name="q"
            defaultValue={q}
            placeholder="Buscar email, nombre o teléfono"
            className="w-64 rounded-lg border border-white/15 bg-surface px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-brand-400 focus:outline-none"
          />
          <button className="rounded-lg bg-white/10 px-3 py-2 text-sm font-medium text-white hover:bg-white/15">
            Buscar
          </button>
        </form>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {(Object.keys(FILTROS) as Filtro[]).map((k) => (
          <Link
            key={k}
            href={`/admin/usuarios?f=${k}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
            className={`rounded-full px-3 py-1 text-xs font-medium ${
              f === k ? "bg-brand-500/25 text-brand-100" : "bg-white/5 text-slate-300 hover:bg-white/10"
            }`}
          >
            {FILTROS[k]}
          </Link>
        ))}
      </div>

      {sp.error && ERRORS[sp.error] && (
        <p className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
          {ERRORS[sp.error]}
        </p>
      )}
      {sp.ok === "eliminado" && (
        <p className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200">
          Usuario eliminado.
        </p>
      )}

      <div className="mt-5 space-y-3">
        {users.length === 0 && (
          <p className="rounded-2xl border border-white/8 px-4 py-10 text-center text-sm text-slate-400">
            No hay usuarios con ese filtro.
          </p>
        )}
        {users.map((u) => {
          const protegido = u.role === "SUPERADMIN" || u.id === me.id;
          const metodos = [
            ...new Set([
              ...u.accounts.map((a) => (a.provider === "google" ? "Google" : a.provider)),
              ...(u.passwordHash ? ["Contraseña"] : []),
            ]),
          ];
          return (
            <div
              key={u.id}
              className={`rounded-2xl border p-4 ${
                u.blockedAt ? "border-red-500/30 bg-red-500/[0.04]" : "border-white/8 bg-surface/40"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 font-medium text-white">
                    {u.name ?? "—"}
                    {u.role === "SUPERADMIN" && (
                      <span className="rounded-md bg-brand-500/20 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-brand-200">
                        Superadmin
                      </span>
                    )}
                    {u.blockedAt && (
                      <span className="rounded-md bg-red-500/20 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-red-200">
                        Bloqueado
                      </span>
                    )}
                    {!u.emailVerified && u.accounts.length === 0 && (
                      <span className="rounded-md bg-amber-500/20 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-amber-200">
                        Email sin validar
                      </span>
                    )}
                  </p>
                  <p className="text-sm text-slate-300">{u.email}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Alta {fmt(u.createdAt)} · {metodos.join(" + ") || "sin método de acceso"} ·{" "}
                    {u._count.bookings} reserva(s){u.phone ? ` · ${u.phone}` : ""}
                  </p>
                  {u.memberships.length > 0 && (
                    <p className="mt-1.5 flex flex-wrap gap-1.5">
                      {u.memberships.map((m) => (
                        <Link
                          key={m.id}
                          href={`/admin/clubes/${m.club.id}`}
                          className="rounded-md bg-white/5 px-2 py-0.5 text-xs text-slate-200 hover:bg-white/10"
                        >
                          {m.club.name} · {m.role}
                        </Link>
                      ))}
                    </p>
                  )}
                </div>

                {!protegido && (
                  <div className="flex flex-wrap items-center gap-2">
                    {!u.blockedAt && (
                      <form action={suplantarUsuario}>
                        <input type="hidden" name="userId" value={u.id} />
                        <SubmitButton
                          pendingText="Entrando…"
                          className="rounded-lg border border-brand-400/40 bg-brand-500/10 px-3 py-1.5 text-xs font-medium text-brand-100 hover:bg-brand-500/20"
                        >
                          Entrar como este usuario
                        </SubmitButton>
                      </form>
                    )}
                    {u.blockedAt ? (
                      <form action={desbloquearUsuario}>
                        <input type="hidden" name="userId" value={u.id} />
                        <SubmitButton
                          pendingText="Desbloqueando…"
                          className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/5"
                        >
                          Desbloquear
                        </SubmitButton>
                      </form>
                    ) : (
                      <form action={bloquearUsuario}>
                        <input type="hidden" name="userId" value={u.id} />
                        <SubmitButton
                          pendingText="Bloqueando…"
                          className="rounded-lg border border-amber-500/30 px-3 py-1.5 text-xs text-amber-200 hover:bg-amber-500/10"
                        >
                          Bloquear
                        </SubmitButton>
                      </form>
                    )}
                    <details className="group relative">
                      <summary className="cursor-pointer list-none rounded-lg border border-red-500/30 px-3 py-1.5 text-xs text-red-300 hover:bg-red-500/10">
                        Eliminar…
                      </summary>
                      <form
                        action={eliminarUsuario}
                        className="absolute right-0 z-10 mt-2 w-72 space-y-2 rounded-xl border border-red-500/30 bg-bg-soft p-3 shadow-xl"
                      >
                        <input type="hidden" name="userId" value={u.id} />
                        <p className="text-xs text-slate-300">
                          Se borra la cuenta y se liberan sus turnos futuros sin seña. No se puede
                          deshacer. Escribí <strong className="text-white">{u.email}</strong> para
                          confirmar:
                        </p>
                        <input
                          name="confirm"
                          required
                          autoComplete="off"
                          className="w-full rounded-lg border border-white/15 bg-surface px-2.5 py-1.5 text-xs text-white focus:border-red-400 focus:outline-none"
                        />
                        <SubmitButton
                          pendingText="Eliminando…"
                          className="w-full rounded-lg bg-red-500/80 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500"
                        >
                          Eliminar definitivamente
                        </SubmitButton>
                      </form>
                    </details>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <h2 className="mt-10 text-sm font-semibold uppercase tracking-wider text-slate-400">
        Actividad reciente del superadmin
      </h2>
      <div className="mt-3 overflow-hidden rounded-2xl border border-white/8">
        <table className="w-full text-xs">
          <tbody className="divide-y divide-white/5">
            {logs.length === 0 && (
              <tr>
                <td className="px-4 py-6 text-center text-slate-500">Sin actividad registrada.</td>
              </tr>
            )}
            {logs.map((l) => (
              <tr key={l.id}>
                <td className="whitespace-nowrap px-4 py-2 text-slate-500">{fmt(l.createdAt)}</td>
                <td className="px-4 py-2 text-slate-300">{l.actorEmail}</td>
                <td className="px-4 py-2 font-medium text-white">{ACCIONES[l.action] ?? l.action}</td>
                <td className="px-4 py-2 text-slate-300">{l.targetEmail ?? ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const ACCIONES: Record<string, string> = {
  IMPERSONATE_START: "Entró como",
  IMPERSONATE_STOP: "Volvió de",
  USER_BLOCK: "Bloqueó",
  USER_UNBLOCK: "Desbloqueó",
  USER_DELETE: "Eliminó",
  CLUB_INVITE_CREATE: "Creó invitación de club",
  CLUB_INVITE_REVOKE: "Revocó invitación",
  CLUB_CREATE: "Creó un club",
  CLUB_RENAME: "Cambió el nombre de un club",
  DEPOSIT_REFUND: "Devolvió una seña",
  PACK_PAYMENT_DELETE: "Borró un pago de pack",
  PACK_DELETE: "Borró un pack de clases",
  ALUMNO_INVITE: "Invitó a un alumno a la app",
  ALUMNO_UNLINK: "Desvinculó la cuenta de un alumno",
  PERSONA_MERGE: "Unificó dos fichas de la misma persona",
  MEMBER_INVITE: "Invitó al club a",
  MEMBER_INVITE_RESEND: "Reenvió invitación a",
};
