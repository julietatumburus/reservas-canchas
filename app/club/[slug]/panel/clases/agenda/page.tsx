import { redirect } from "next/navigation";

/** La agenda ahora es la portada de Clases. */
export default async function AgendaRedirect({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string>>;
}) {
  const { slug } = await params;
  const q = new URLSearchParams(await searchParams).toString();
  redirect(`/club/${slug}/panel/clases${q ? `?${q}` : ""}`);
}
