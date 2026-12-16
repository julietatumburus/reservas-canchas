import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { AuthShell, safeDest } from "@/components/auth/auth-shell";
import { RegisterForm } from "@/components/auth/forms";
import { GoogleButton } from "@/components/auth/google-button";

export default async function RegistrarsePage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string; email?: string }>;
}) {
  const sp = await searchParams;
  const dest = safeDest(sp.callbackUrl);
  const invitado = (sp.email ?? "").slice(0, 254);
  if ((await auth())?.user) redirect(dest);

  return (
    <AuthShell
      title="Crear cuenta"
      subtitle={
        invitado
          ? "Te invitaron a gestionar un club. Creá tu cuenta con el email de la invitación (o entrá con Google con ese mismo email)."
          : "Registrate para reservar turnos y pagar la seña online."
      }
    >
      <GoogleButton dest={dest} />
      <RegisterForm dest={dest} defaultEmail={invitado} />
      <p className="mt-8 text-center text-sm text-slate-400">
        ¿Ya tenés cuenta?{" "}
        <Link href={`/ingresar?callbackUrl=${encodeURIComponent(dest)}`} className="text-brand-300 hover:underline">
          Ingresá
        </Link>
      </p>
    </AuthShell>
  );
}
