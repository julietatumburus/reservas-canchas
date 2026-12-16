import Link from "next/link";
import { AuthShell, safeDest } from "@/components/auth/auth-shell";
import { VerifyForm } from "@/components/auth/forms";

export default async function VerificarPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string; dest?: string }>;
}) {
  const sp = await searchParams;
  const email = (sp.email ?? "").trim().toLowerCase();
  const dest = safeDest(sp.dest);

  return (
    <AuthShell
      title="Revisá tu mail"
      subtitle={
        <>
          Te mandamos un código de 6 dígitos a <strong className="text-white">{email || "tu email"}</strong>.
          Si no lo ves, buscá en spam o promociones.
        </>
      }
    >
      {email ? (
        <VerifyForm email={email} dest={dest} />
      ) : (
        <p className="text-sm text-slate-400">Falta el email.</p>
      )}
      <p className="mt-8 text-center text-sm text-slate-400">
        ¿Te equivocaste de email?{" "}
        <Link href="/registrarse" className="text-brand-300 hover:underline">
          Volver al registro
        </Link>
      </p>
    </AuthShell>
  );
}
