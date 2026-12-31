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
      <h1 className="mb-3 text-2xl font-bold tracking-tight text-white sm:mb-0">Clases</h1>
      <p className="mt-1 mb-4 hidden text-sm text-slate-400 sm:block">
        Tocá una clase para marcar quién vino. Tocá una hora libre para crear una clase.
      </p>
      <ClasesTabs slug={slug} />
      {children}
    </div>
  );
}
