"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { logActionError } from "@/lib/action-logging";
import { writeAuditLog } from "@/lib/auth/audit";
import { getSession } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { errorState, formValue } from "@/lib/form-helpers";
import { assertServerActionOrigin, type RequestContext } from "@/lib/security/request-context";
import type { LibraryActionState } from "./action-state";
import { appendChapter } from "./new-chapter";
import { assertCanPerform } from "./permissions";
import { BookApprovedError } from "./writable-book";

/** Crea el capítulo siguiente y lo abre, sin formularios de por medio. */
export async function createNextChapterAction(
  _previousState: LibraryActionState,
  formData: FormData,
): Promise<LibraryActionState> {
  let context: RequestContext | undefined;

  try {
    context = await assertServerActionOrigin();
  } catch {
    return errorState("No se ha podido validar la solicitud.");
  }

  const session = await getSession();

  if (!session) redirect("/login");

  try {
    assertCanPerform(session.workspace.role, "section:create");
  } catch {
    return errorState("No tienes permisos para crear capítulos.");
  }

  const bookId = z.string().uuid().safeParse(formValue(formData, "bookId"));
  const book = bookId.success
    ? await prisma.book.findFirst({
        where: { id: bookId.data, workspaceId: session.workspace.id, deletedAt: null },
        select: { id: true },
      })
    : null;

  if (!book) return errorState("El libro no existe en este espacio de trabajo.");

  let sectionId: string;

  try {
    const chapter = await prisma.$transaction((transaction) =>
      appendChapter(transaction, session.workspace.id, book.id),
    );
    sectionId = chapter.id;
  } catch (error) {
    if (error instanceof BookApprovedError) return errorState(error.message);
    logActionError("books.next_chapter_error", context, error);
    return errorState("No se ha podido crear el capítulo. Inténtalo de nuevo.");
  }

  await writeAuditLog(
    {
      action: "BOOK_SECTION_CREATED",
      entityType: "BookSection",
      entityId: sectionId,
      workspaceId: session.workspace.id,
      actorId: session.user.id,
      metadata: { type: "CHAPTER" },
    },
    context,
  );

  revalidatePath(`/books/${book.id}`);

  redirect(`/books/${book.id}/sections/${sectionId}`);
}
