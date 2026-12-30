import Link from "next/link";
import { auth } from "@/lib/auth";
import { buscarInvitacionAlumno } from "@/lib/alumno-invite";
import { AuthShell } from "@/components/auth/auth-shell";
import { SubmitButton } from "@/components/ui/submit-button";
import { aceptarInvitacion } from "./actions";

export const metadata = { title: "Invitación · MiCancha", robots: { index: false } };

export default async function InvitacionAlumnoPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { token } = await params;
  const { error } = await searchParams;
  const [alumno, session] = await Promise.all([buscarInvitacionAlumno(token), auth()]);
  const aqui = `/alumno/${token}`;

  if (!alumno) {
    return (
      <AuthShell title="Invitación no válida" subtitle="El link ya se usó o venció. Pedile al club que te mande uno nuevo.">
        <Link href="/mis-clases" className="block rounded-xl border border-white/15 px-4 py-2.5 text-center text-sm text-white hover:bg-white/5">
          Ir a Mis clases
        </Link>
      </AuthShell>
    );
  }

  const nombre = alumno.name.split(" ")[0];
  return (
    <AuthShell
      title={`¡Hola ${nombre}!`}
      subtitle={`${alumno.club.name} te invitó a MiCancha para que veas tu pack, las clases que te quedan y tu asistencia.`}
    >
      {error && (
        <p className="mb-4 rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300">
          No se pudo aceptar la invitación. Probá de nuevo o pedile al club un link nuevo.
        </p>
      )}
      {session?.user ? (
        <form action={aceptarInvitacion} className="space-y-3">
          <input type="hidden" name="token" value={token} />
          <p className="text-sm text-slate-300">
            Vas a vincular tu cuenta <span className="font-medium text-white">{session.user.email}</span> como alumno de{" "}
            <span className="font-medium text-white">{alumno.club.name}</span>.
          </p>
          <SubmitButton
            pendingText="Aceptando…"
            className="w-full rounded-xl bg-gradient-to-r from-brand-400 to-accent-400 px-4 py-3 text-sm font-semibold text-[#06121f]"
          >
            Aceptar invitación
          </SubmitButton>
          <p className="text-center text-xs text-slate-500">¿No sos vos? Salí y entrá con tu cuenta.</p>
        </form>
      ) : (
        <div className="space-y-3">
          <Link
            href={`/registrarse?callbackUrl=${encodeURIComponent(aqui)}`}
            className="block rounded-xl bg-gradient-to-r from-brand-400 to-accent-400 px-4 py-3 text-center text-sm font-semibold text-[#06121f]"
          >
            Crear mi cuenta
          </Link>
          <Link
            href={`/ingresar?callbackUrl=${encodeURIComponent(aqui)}`}
            className="block rounded-xl border border-white/15 px-4 py-3 text-center text-sm text-white hover:bg-white/5"
          >
            Ya tengo cuenta
          </Link>
          <p className="text-center text-xs text-slate-500">Podés entrar con Google. Después volvés acá para aceptar.</p>
        </div>
      )}
    </AuthShell>
  );
}
