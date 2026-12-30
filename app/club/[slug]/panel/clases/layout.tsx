import { ClasesTabs } from "@/components/clases/clases-tabs";

export default async function ClasesLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight text-white">Clases</h1>
      <p className="mt-1 mb-4 text-sm text-slate-400">
        Grupos por horario, asistencia, packs del mes y pagos de los alumnos.
      </p>
      <ClasesTabs slug={slug} />
      {children}
    </div>
  );
}
