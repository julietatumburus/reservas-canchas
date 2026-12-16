import Link from "next/link";
import { requireSuperadmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { clubUrl } from "@/lib/tenant";
import { StatusBadge } from "@/components/admin/status-badge";
import { SubmitButton } from "@/components/ui/submit-button";
import { ROOT_DOMAIN } from "@/lib/env";
import { crearClubAdmin } from "./actions";
import { MailTest } from "@/components/admin/mail-test";

const ERRORS: Record<string, string> = {
  nombre: "Poné un nombre válido para el club.",
  slug: "El subdominio solo puede tener letras, números y guiones (3 a 32).",
  "slug-taken": "Ese subdominio ya está en uso.",
  email: "El email del admin no es válido.",
};

const inputClass =
  "w-full rounded-xl border border-white/15 bg-surface px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-brand-400 focus:outline-none";

export default async function AdminClubsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  await requireSuperadmin();
  const { error } = await searchParams;

  const clubs = await prisma.club.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      _count: { select: { courts: true, bookings: true } },
      memberships: {
        where: { role: "OWNER" },
        include: { user: true },
        take: 1,
      },
    },
  });

  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight text-white">Clubes</h1>
      <p className="mt-1 text-sm text-slate-400">
        {clubs.length} club(es) en la plataforma.
      </p>

      <div className="mt-6">
        <MailTest
          keyInfo={
            process.env.RESEND_API_KEY
              ? `cargada (${process.env.RESEND_API_KEY.slice(0, 3)}…, ${process.env.RESEND_API_KEY.length} caracteres)`
              : "FALTA"
          }
          from={process.env.EMAIL_FROM || "FALTA"}
        />
      </div>

      <details
        open={!!error || clubs.length === 0}
        className="mt-6 rounded-2xl border border-brand-400/25 bg-brand-500/[0.05] p-5"
      >
        <summary className="cursor-pointer text-sm font-semibold text-white">
          + Crear club e invitar a su admin
        </summary>
        {error && ERRORS[error] && (
          <p className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
            {ERRORS[error]}
          </p>
        )}
        <form action={crearClubAdmin} className="mt-4 grid gap-4 sm:grid-cols-2">
          <label>
            <span className="mb-1.5 block text-xs font-medium text-slate-400">Nombre del club</span>
            <input name="nombre" required placeholder="Club La Quinta" className={inputClass} />
          </label>
          <label>
            <span className="mb-1.5 block text-xs font-medium text-slate-400">
              Subdominio ({`<subdominio>.${ROOT_DOMAIN}`})
            </span>
            <input name="slug" required placeholder="laquinta" pattern="[a-zA-Z0-9-]+" className={inputClass} />
          </label>
          <label>
            <span className="mb-1.5 block text-xs font-medium text-slate-400">Ciudad (opcional)</span>
            <input name="ciudad" placeholder="Córdoba" className={inputClass} />
          </label>
          <div>
            <span className="mb-1.5 block text-xs font-medium text-slate-400">Deportes</span>
            <div className="flex flex-wrap gap-2">
              {(["PADEL", "TENIS", "FUTBOL", "OTRO"] as const).map((sp) => (
                <label
                  key={sp}
                  className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-surface px-2.5 py-1.5 text-xs text-slate-200 has-[:checked]:border-brand-400 has-[:checked]:bg-brand-500/15"
                >
                  <input type="checkbox" name="sports" value={sp} defaultChecked={sp === "PADEL"} className="accent-brand-400" />
                  {sp.charAt(0) + sp.slice(1).toLowerCase()}
                </label>
              ))}
            </div>
          </div>
          <label>
            <span className="mb-1.5 block text-xs font-medium text-slate-400">
              Email del admin del club (le llega la invitación)
            </span>
            <input name="adminEmail" type="email" placeholder="admin@club.com" className={inputClass} />
          </label>
          <label>
            <span className="mb-1.5 block text-xs font-medium text-slate-400">Rol</span>
            <select name="adminRole" defaultValue="OWNER" className={inputClass}>
              <option value="OWNER">Dueño (todo, incluida la cuenta de MercadoPago)</option>
              <option value="ADMIN">Admin</option>
            </select>
          </label>
          <div className="sm:col-span-2">
            <SubmitButton
              pendingText="Creando…"
              className="rounded-xl bg-gradient-to-r from-brand-400 to-accent-400 px-5 py-2.5 text-sm font-semibold text-[#06121f]"
            >
              Crear club y enviar invitación
            </SubmitButton>
          </div>
        </form>
      </details>

      <div className="mt-6 overflow-hidden rounded-2xl border border-white/8">
        <table className="w-full text-sm">
          <thead className="bg-white/[0.03] text-left text-xs uppercase tracking-wider text-slate-400">
            <tr>
              <th className="px-4 py-3 font-medium">Club</th>
              <th className="px-4 py-3 font-medium">Dueño</th>
              <th className="px-4 py-3 font-medium">Canchas</th>
              <th className="px-4 py-3 font-medium">Suscripción</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {clubs.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                  Todavía no hay clubes registrados.
                </td>
              </tr>
            )}
            {clubs.map((c) => (
              <tr key={c.id} className="hover:bg-white/[0.02]">
                <td className="px-4 py-3">
                  <p className="font-medium text-white">{c.name}</p>
                  <a
                    href={clubUrl(c.slug)}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-brand-300 hover:underline"
                  >
                    {c.slug}
                  </a>
                </td>
                <td className="px-4 py-3 text-slate-300">
                  {c.memberships[0]?.user.email ?? "—"}
                </td>
                <td className="px-4 py-3 text-slate-300">{c._count.courts}</td>
                <td className="px-4 py-3">
                  <StatusBadge status={c.subscriptionStatus} />
                </td>
                <td className="px-4 py-3 text-right">
                  <Link
                    href={`/admin/clubes/${c.id}`}
                    className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10"
                  >
                    Gestionar
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
