import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth/session";
import { isPart } from "@/lib/editorial/simple-parts";
import { PartWorkspace } from "./workspace";

export const metadata = { title: "Manuscrito" };

export default async function Parts({
  params,
  searchParams,
}: {
  params: Promise<{ bookId: string }>;
  searchParams: Promise<{ tipo?: string; id?: string }>;
}) {
  const { bookId } = await params;
  const { tipo, id } = await searchParams;
  if (!isPart(tipo)) notFound();
  const session = await requireSession();
  return <PartWorkspace session={session} bookId={bookId} part={tipo} id={id} />;
}
