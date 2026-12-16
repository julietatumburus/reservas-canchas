import { requireSuperadmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { SubmitButton } from "@/components/ui/submit-button";
import { InviteForm } from "@/components/admin/invite-form";
import { revocarInvitacion } from "../user-actions";

const fmt = (d: Date) =>
  new Intl.DateTimeFormat("es-AR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(d);

export default async function InvitacionesPage() {
  await requireSuperadmin();
  const invites = await prisma.clubInvite.findMany({ orderBy: { createdAt: "desc" }, take: 50 });
  const now = new Date();

  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight text-white">Invitaciones de clubes</h1>
      <p className="mt-1 text-sm text-slate-400">
        El alta de clubes (/registrar-club) solo funciona con un link de invitación. Cada link sirve
        para un club y vence solo.
      </p>

      <div className="mt-6">
        <InviteForm />
      </div>

      <div className="mt-6 overflow-hidden rounded-2xl border border-white/8">
        <table className="w-full text-sm">
          <thead className="bg-white/[0.03] text-left text-xs uppercase tracking-wider text-slate-400">
            <tr>
              <th className="px-4 py-3 font-medium">Nota</th>
              <th className="px-4 py-3 font-medium">Creada</th>
              <th className="px-4 py-3 font-medium">Estado</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {invites.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                  Todavía no generaste invitaciones.
                </td>
              </tr>
            )}
            {invites.map((i) => {
              const vigente = !i.usedAt && i.expires > now;
              return (
                <tr key={i.id}>
                  <td className="px-4 py-3 text-white">{i.note ?? "—"}</td>
                  <td className="px-4 py-3 text-slate-400">{fmt(i.createdAt)}</td>
                  <td className="px-4 py-3 text-xs">
                    {i.usedAt ? (
                      <span className="text-emerald-300">Usada {fmt(i.usedAt)} · {i.usedBy}</span>
                    ) : vigente ? (
                      <span className="text-brand-200">Vigente hasta {fmt(i.expires)}</span>
                    ) : (
                      <span className="text-slate-500">Vencida / revocada</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {vigente && (
                      <form action={revocarInvitacion}>
                        <input type="hidden" name="id" value={i.id} />
                        <SubmitButton
                          pendingText="Revocando…"
                          className="rounded-lg border border-red-500/30 px-3 py-1.5 text-xs text-red-300 hover:bg-red-500/10"
                        >
                          Revocar
                        </SubmitButton>
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
