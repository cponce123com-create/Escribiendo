import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth/session";
import { canPerform } from "@/lib/books/permissions";
import { prisma } from "@/lib/db";
import { PassageForm } from "./passage-form";

export const metadata = { title: "Recibir desde Lee.pe" };

export default async function LeePePage() {
  const session = await requireSession();
  const role = session.workspace.role;
  if (!canPerform(role, "section:create") || !canPerform(role, "section:update")) {
    redirect("/books");
  }

  const books = await prisma.book.findMany({
    where: { workspaceId: session.workspace.id, deletedAt: null },
    select: { id: true, title: true },
    orderBy: { updatedAt: "desc" },
  });

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="font-serif text-3xl">Recibir desde Lee.pe</h1>
      <p className="mt-3">
        Usa esta opción solo si acabas de copiar tu pasaje en Lee.pe. El texto se guardará como un
        capítulo nuevo del libro elegido, visible para quienes tienen acceso al manuscrito.
      </p>
      {books.length ? (
        <PassageForm books={books} />
      ) : (
        <p className="mt-6">Crea un libro en tu biblioteca antes de importar una cita.</p>
      )}
    </div>
  );
}
