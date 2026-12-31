import { redirect } from "next/navigation";

/** Las particulares se ven en el calendario y se crean en "Nueva clase". */
export default async function ParticularesRedirect({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ nueva?: string }>;
}) {
  const { slug } = await params;
  const { nueva } = await searchParams;
  redirect(`/club/${slug}/panel/clases${nueva ? "/nueva?tipo=particular" : ""}`);
}
