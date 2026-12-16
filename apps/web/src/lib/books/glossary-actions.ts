"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { countWordsInDocument } from "@escribiendo/book-schema";
import type { Prisma } from "@escribiendo/database";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/auth/audit";
import { assertServerActionOrigin, type RequestContext } from "@/lib/security/request-context";
import { errorState, formValue, successState } from "@/lib/form-helpers";
import type { ActionState } from "@/lib/action-state";
import { logActionError } from "@/lib/action-logging";
import { assertCanPerform, canPerform } from "./permissions";
import { recomputeBookTotals } from "./statistics";
import { BookApprovedError, lockWritableBook } from "./writable-book";
import { buildGlossaryDocument } from "./glossary";

const termSchema = z.object({
  bookId: z.string().uuid(),
  term: z.string().trim().min(1, "El término es obligatorio.").max(160),
  definition: z.string().trim().min(1, "La definición es obligatoria.").max(2000),
});

const updateSchema = termSchema.extend({ id: z.string().uuid() });

function duplicateTerm(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "P2002"
  );
}

async function bookInWorkspace(bookId: string, workspaceId: string) {
  return prisma.book.findFirst({
    where: { id: bookId, workspaceId, deletedAt: null },
    select: { id: true, title: true },
  });
}

function revalidateGlossary(bookId: string): void {
  for (const path of ["", "/glossary", "/edit", "/preview"])
    revalidatePath(`/books/${bookId}${path}`);
}

export async function createGlossaryTermAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    await assertServerActionOrigin();
  } catch {
    return errorState("No se ha podido validar la solicitud.");
  }

  const session = await getSession();

  if (!session) {
    redirect("/login");
  }

  try {
    assertCanPerform(session.workspace.role, "section:update");
  } catch {
    return errorState("No tienes permisos para editar el glosario.");
  }

  const parsed = termSchema.safeParse({
    bookId: formValue(formData, "bookId"),
    term: formValue(formData, "term"),
    definition: formValue(formData, "definition"),
  });

  if (!parsed.success) {
    return errorState("Revisa el término y la definición.");
  }

  const book = await bookInWorkspace(parsed.data.bookId, session.workspace.id);

  if (!book) {
    return errorState("El libro no existe en este espacio de trabajo.");
  }

  try {
    await prisma.bookGlossaryTerm.create({
      data: {
        bookId: book.id,
        term: parsed.data.term,
        definition: parsed.data.definition,
      },
    });
  } catch (error) {
    return errorState(
      duplicateTerm(error)
        ? "Ya existe un término con ese nombre en este libro."
        : "No se ha podido guardar el término.",
    );
  }

  revalidateGlossary(book.id);

  return successState("Término añadido.");
}

export async function updateGlossaryTermAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    await assertServerActionOrigin();
  } catch {
    return errorState("No se ha podido validar la solicitud.");
  }

  const session = await getSession();

  if (!session) {
    redirect("/login");
  }

  try {
    assertCanPerform(session.workspace.role, "section:update");
  } catch {
    return errorState("No tienes permisos para editar el glosario.");
  }

  const parsed = updateSchema.safeParse({
    id: formValue(formData, "id"),
    bookId: formValue(formData, "bookId"),
    term: formValue(formData, "term"),
    definition: formValue(formData, "definition"),
  });

  if (!parsed.success) {
    return errorState("Revisa el término y la definición.");
  }

  const book = await bookInWorkspace(parsed.data.bookId, session.workspace.id);

  if (!book) {
    return errorState("El libro no existe en este espacio de trabajo.");
  }

  try {
    const updated = await prisma.bookGlossaryTerm.updateMany({
      where: { id: parsed.data.id, bookId: book.id },
      data: { term: parsed.data.term, definition: parsed.data.definition },
    });

    if (updated.count !== 1) {
      return errorState("El término ya no existe.");
    }
  } catch (error) {
    return errorState(
      duplicateTerm(error)
        ? "Ya existe un término con ese nombre en este libro."
        : "No se ha podido guardar el término.",
    );
  }

  revalidateGlossary(book.id);

  return successState("Término actualizado.");
}

export async function deleteGlossaryTermAction(formData: FormData): Promise<void> {
  try {
    await assertServerActionOrigin();
  } catch {
    return;
  }

  const session = await getSession();

  if (!session) {
    redirect("/login");
  }

  if (!session || !canPerform(session.workspace.role, "section:update")) {
    return;
  }

  const parsed = z
    .object({ id: z.string().uuid(), bookId: z.string().uuid() })
    .safeParse({ id: formValue(formData, "id"), bookId: formValue(formData, "bookId") });

  if (!parsed.success) {
    return;
  }

  const book = await bookInWorkspace(parsed.data.bookId, session.workspace.id);

  if (!book) {
    return;
  }

  await prisma.bookGlossaryTerm.deleteMany({
    where: { id: parsed.data.id, bookId: book.id },
  });

  revalidateGlossary(book.id);
}

class GlossaryPermissionError extends Error {}

/**
 * Crea o actualiza la sección GLOSSARY con los términos actuales.
 *
 * La sección es contenido normal: se revisa, se previsualiza y se exporta como
 * cualquier otra, y el autor puede retocarla después.
 */
export async function syncGlossarySectionAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  let context: RequestContext;

  try {
    context = await assertServerActionOrigin();
  } catch {
    return errorState("No se ha podido validar la solicitud.");
  }

  const session = await getSession();

  if (!session) {
    redirect("/login");
  }

  try {
    assertCanPerform(session.workspace.role, "section:update");
  } catch {
    return errorState("No tienes permisos para editar el glosario.");
  }

  const bookId = z.string().uuid().safeParse(formValue(formData, "bookId"));

  if (!bookId.success) {
    return errorState("El libro no es válido.");
  }

  const book = await bookInWorkspace(bookId.data, session.workspace.id);

  if (!book) {
    return errorState("El libro no existe en este espacio de trabajo.");
  }

  const terms = await prisma.bookGlossaryTerm.findMany({
    where: { bookId: book.id },
    orderBy: { term: "asc" },
    select: { term: true, definition: true },
  });

  if (terms.length === 0) {
    return errorState("Añade al menos un término antes de generar el glosario.");
  }

  const document = buildGlossaryDocument(terms);
  const wordCount = countWordsInDocument(document);
  const content = document as unknown as Prisma.InputJsonValue;
  const canCreate = canPerform(session.workspace.role, "section:create");
  let section: { id: string; created: boolean };

  try {
    section = await prisma.$transaction(async (transaction) => {
      await lockWritableBook(transaction, session.workspace.id, book.id);
      const existing = await transaction.bookSection.findFirst({
        where: { bookId: book.id, type: "GLOSSARY", deletedAt: null },
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        select: { id: true, title: true, version: true },
      });

      if (!existing && !canCreate) throw new GlossaryPermissionError();

      const version = (existing?.version ?? 0) + 1;
      const last = existing
        ? null
        : await transaction.bookSection.aggregate({
            where: { bookId: book.id, parentId: null, deletedAt: null },
            _max: { sortOrder: true },
          });
      const saved = existing
        ? await transaction.bookSection.update({
            where: { id: existing.id },
            data: { content, wordCount, version },
            select: { id: true, title: true },
          })
        : await transaction.bookSection.create({
            data: {
              bookId: book.id,
              type: "GLOSSARY",
              title: "Glosario",
              content,
              wordCount,
              version,
              sortOrder: (last?._max.sortOrder ?? -1) + 1,
            },
            select: { id: true, title: true },
          });

      await transaction.sectionRevision.create({
        data: {
          sectionId: saved.id,
          createdById: session.user.id,
          version,
          content,
          wordCount,
          reason: "MANUAL",
          title: saved.title,
        },
      });
      await recomputeBookTotals(transaction, book.id);

      return { id: saved.id, created: !existing };
    });
  } catch (error) {
    if (error instanceof BookApprovedError) return errorState(error.message);
    if (error instanceof GlossaryPermissionError) {
      return errorState("No tienes permisos para crear la sección de glosario.");
    }

    logActionError("books.glossary_sync_error", context, error);
    return errorState("No se ha podido generar el glosario. Inténtalo de nuevo.");
  }

  await writeAuditLog(
    {
      action: "BOOK_GLOSSARY_SYNCED",
      entityType: "Book",
      entityId: book.id,
      workspaceId: session.workspace.id,
      actorId: session.user.id,
      metadata: { terms: terms.length, sectionId: section.id },
    },
    context,
  );

  revalidateGlossary(book.id);

  return successState(
    section.created ? "Sección de glosario creada." : "Sección de glosario actualizada.",
  );
}
