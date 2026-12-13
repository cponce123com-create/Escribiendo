import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LayoutProfileForm } from "@/components/layout/layout-profile-form";
import { requireSession } from "@/lib/auth/session";
import { canPerform } from "@/lib/books/permissions";
import { getBook } from "@/lib/books/queries";
import { prisma } from "@/lib/db";
import { getLayoutProfile } from "@/lib/layout/profiles";

export const metadata: Metadata = {
  title: "Editar perfil de página",
};

interface EditProfilePageProps {
  params: Promise<{ bookId: string; profileId: string }>;
}

export default async function EditLayoutProfilePage({ params }: EditProfilePageProps) {
  const session = await requireSession();
  const { bookId, profileId } = await params;

  const book = await getBook(session, bookId);

  if (!book) {
    notFound();
  }

  const profile = await getLayoutProfile(session, profileId);

  if (!profile) {
    notFound();
  }

  if (!canPerform(session.workspace.role, "layout:manage")) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <h1 className="font-serif text-3xl text-ink">Sin permisos</h1>
        <p className="text-sm text-ink-soft">
          No tienes permisos para gestionar la maquetación de este estudio.
        </p>
        <Link className="btn btn-secondary" href={`/books/${book.id}/layout`}>
          Volver a la maquetación
        </Link>
      </div>
    );
  }

  const affected = profile.usedBy
    ? await prisma.book.findMany({
        where: {
          workspaceId: session.workspace.id,
          deletedAt: null,
          editions: { some: { layoutProfileId: profile.id } },
        },
        select: { id: true, title: true },
        orderBy: { title: "asc" },
      })
    : [];
  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <header className="space-y-3">
        <p className="eyebrow">
          <Link className="underline" href={`/books/${book.id}/layout`}>
            Maquetación
          </Link>
        </p>
        <h1 className="font-serif text-[clamp(1.8rem,3.5vw,2.6rem)] leading-[1.05] text-ink">
          {profile.name}
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-ink-soft">
          Cambia la geometría y guarda. La vista previa se recalcula con los nuevos valores.
        </p>
      </header>

      {affected.length > 0 && (
        <aside className="panel p-4 text-sm">
          <p className="font-semibold">Libros que cambiarán al guardar</p>
          <ul className="my-2 list-inside list-disc">
            {affected.map((item) => (
              <li key={item.id}>{item.title}</li>
            ))}
          </ul>
          {profile.usedBy > 1 && (
            <p>
              Para editar solo este libro,{" "}
              <Link className="underline" href={`/books/${book.id}/layout`}>
                vuelve a Maquetación
              </Link>
              , selecciona el perfil y marca «Crear una copia para este libro».
            </p>
          )}
        </aside>
      )}
      <section className="panel p-6">
        <LayoutProfileForm mode="edit" profile={profile} bookId={book.id} />
      </section>
    </div>
  );
}
