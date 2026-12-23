import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { EsquemaDesactualizado } from "@/components/app/schema-error";
import { PublicHome } from "@/components/home/public-home";
import { isAppError } from "@/lib/errors";

export const metadata: Metadata = {
  title: "Escritura, maquetación y exportación de libros",
  description:
    "Planifica tu historia, escribe por capítulos y prepara tu libro en PDF, EPUB o DOCX con Escribiendo, el estudio de Editorial No Para Todos.",
  robots: { index: true, follow: false },
};

export default async function HomePage() {
  let session;
  try {
    session = await getSession();
  } catch (error) {
    if (isAppError(error) && error.code === "CONFIGURATION_ERROR") {
      return <EsquemaDesactualizado />;
    }
    throw error;
  }

  if (session) redirect("/dashboard");
  return <PublicHome />;
}
