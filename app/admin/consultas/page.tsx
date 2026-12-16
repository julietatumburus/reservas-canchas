import { requireSuperadmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PushToggle } from "@/components/panel/push-toggle";
import { SubmitButton } from "@/components/ui/submit-button";
import { marcarConsulta } from "../actions";

const fmt = (d: Date) =>
  new Intl.DateTimeFormat("es-AR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(d);

const waLink = (phone: string) => `https://wa.me/${phone.replace(/[^\d]/g, "")}`;

export default async function ConsultasPage() {
  await requireSuperadmin();
  const consultas = await prisma.contactRequest.findMany({
    orderBy: [{ handled: "asc" }, { createdAt: "desc" }],
    take: 200,
  });
  const pendientes = consultas.filter((c) => !c.handled).length;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Consultas</h1>
          <p className="mt-1 text-sm text-slate-400">
            Clubes que pidieron información desde la web · {pendientes} sin responder
          </p>
        </div>
        <div className="max-w-sm rounded-2xl border border-white/8 bg-surface/50 p-4">
          <p className="mb-2 text-xs text-slate-400">Avisarme en este dispositivo cuando llegue una:</p>
          <PushToggle />
        </div>
      </div>

      <p className="mt-4 rounded-xl border border-white/8 bg-white/[0.02] px-4 py-3 text-xs text-slate-400">
        Para dar de alta un club, pasale el link <code className="text-slate-200">/registrar-club</code>{" "}
        (no aparece en la web). Se registra, crea su club y queda como dueño.
      </p>

      <div className="mt-6 space-y-3">
        {consultas.length === 0 && (
          <p className="rounded-2xl border border-dashed border-white/10 bg-surface/30 px-5 py-8 text-center text-sm text-slate-400">
            Todavía no llegaron consultas.
          </p>
        )}
        {consultas.map((c) => (
          <div
            key={c.id}
            className={[
              "rounded-2xl border p-5",
              c.handled ? "border-white/5 bg-surface/20 opacity-60" : "border-white/8 bg-surface/50",
            ].join(" ")}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold text-white">
                  {c.club}
                  {c.city && <span className="ml-2 font-normal text-slate-400">{c.city}</span>}
                  {c.courts && (
                    <span className="ml-2 rounded-md bg-white/5 px-1.5 py-0.5 text-xs text-slate-300">
                      {c.courts} canchas
                    </span>
                  )}
                </p>
                <p className="mt-0.5 text-sm text-slate-300">
                  {c.name} · {fmt(c.createdAt)}
                </p>
                {c.message && <p className="mt-2 whitespace-pre-wrap text-sm text-slate-400">{c.message}</p>}
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {c.phone && (
                  <a
                    href={waLink(c.phone)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-lg border border-emerald-500/30 px-3 py-1.5 text-xs text-emerald-300 hover:bg-emerald-500/10"
                  >
                    WhatsApp {c.phone}
                  </a>
                )}
                <a
                  href={`mailto:${c.email}?subject=${encodeURIComponent("MiCancha - " + c.club)}`}
                  className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/5"
                >
                  {c.email}
                </a>
                <form action={marcarConsulta}>
                  <input type="hidden" name="id" value={c.id} />
                  <input type="hidden" name="handled" value={String(c.handled)} />
                  <SubmitButton
                    pendingText="…"
                    className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/5"
                  >
                    {c.handled ? "Marcar pendiente" : "✓ Respondida"}
                  </SubmitButton>
                </form>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
