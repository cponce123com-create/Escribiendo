"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { logActionError } from "@/lib/action-logging";
import { writeAuditLog } from "@/lib/auth/audit";
import { getSession } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { errorState, formValue, successState } from "@/lib/form-helpers";
import { assertServerActionOrigin, type RequestContext } from "@/lib/security/request-context";
import type { LibraryActionState } from "./action-state";
import { canPerform } from "./permissions";
import { restoreSection, RestoreSectionError } from "./trash";
import { BookApprovedError } from "./writable-book";

const uuidSchema = z.string().uuid();

export async function restoreBookAction(
  _previousState: LibraryActionState,
  formData: FormData,
): Promise<LibraryActionState> {
  let context: RequestContext;

  try {
    context = await assertServerActionOrigin();
  } catch {
    return errorState("No se ha podido validar la solicitud.");
  }

  const session = await getSession();
  if (!session) redirect("/login");

  if (!canPerform(session.workspace.role, "book:delete")) {
    return errorState("No tienes permisos para recuperar libros.");
  }

  const bookId = uuidSchema.safeParse(formValue(formData, "id"));
  if (!bookId.success) return errorState("El libro no es válido.");

  try {
    const restored = await prisma.book.updateMany({
      where: { id: bookId.data, workspaceId: session.workspace.id, deletedAt: { not: null } },
      data: { deletedAt: null },
    });
    if (restored.count !== 1) return errorState("Ese libro ya no está en la papelera.");
  } catch (error) {
    logActionError("books.restore_error", context, error);
    return errorState("No se ha podido recuperar el libro. Inténtalo de nuevo.");
  }

  await writeAuditLog(
    {
      action: "BOOK_RESTORED",
      entityType: "Book",
      entityId: bookId.data,
      workspaceId: session.workspace.id,
      actorId: session.user.id,
    },
    context,
  );

  revalidatePath("/books", "layout");
  revalidatePath("/dashboard");

  return successState("Libro recuperado. Ya está otra vez en tu biblioteca.");
}

export async function restoreSectionAction(
  _previousState: LibraryActionState,
  formData: FormData,
): Promise<LibraryActionState> {
  let context: RequestContext;

  try {
    context = await assertServerActionOrigin();
  } catch {
    return errorState("No se ha podido validar la solicitud.");
  }

  const session = await getSession();
  if (!session) redirect("/login");

  if (!canPerform(session.workspace.role, "section:delete")) {
    return errorState("No tienes permisos para recuperar secciones.");
  }

  const bookId = uuidSchema.safeParse(formValue(formData, "bookId"));
  const sectionId = uuidSchema.safeParse(formValue(formData, "id"));
  if (!bookId.success || !sectionId.success) return errorState("La sección no es válida.");

  let result: { title: string; restored: number };

  try {
    result = await prisma.$transaction((transaction) =>
      restoreSection(transaction, {
        workspaceId: session.workspace.id,
        bookId: bookId.data,
        sectionId: sectionId.data,
      }),
    );
  } catch (error) {
    if (error instanceof RestoreSectionError || error instanceof BookApprovedError) {
      return errorState(error.message);
    }
    logActionError("books.section_restore_error", context, error);
    return errorState("No se ha podido recuperar la sección. Inténtalo de nuevo.");
  }

  await writeAuditLog(
    {
      action: "BOOK_SECTION_RESTORED",
      entityType: "BookSection",
      entityId: sectionId.data,
      workspaceId: session.workspace.id,
      actorId: session.user.id,
      metadata: { affectedSections: result.restored },
    },
    context,
  );

  revalidatePath(`/books/${bookId.data}`, "layout");

  return successState(`«${result.title}» ha vuelto al libro.`);
}
