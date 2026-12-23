"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActionError } from "@/lib/action-logging";
import type { ActionState } from "@/lib/action-state";
import { writeAuditLog } from "@/lib/auth/audit";
import { getSession } from "@/lib/auth/session";
import { generateToken, hashToken } from "@/lib/auth/tokens";
import { canPerform } from "@/lib/books/permissions";
import { prisma } from "@/lib/db";
import { errorState, formValue, successState } from "@/lib/form-helpers";
import { assertServerActionOrigin, type RequestContext } from "@/lib/security/request-context";

export interface ShareActionState extends ActionState {
  /** Ruta del enlace recién creado. Solo se conoce en este momento. */
  sharePath?: string;
}

const MAX_ACTIVE_LINKS = 20;
const DAY_MS = 24 * 60 * 60 * 1_000;

const createSchema = z.object({
  bookId: z.string().uuid(),
  label: z.string().trim().min(1, "Escribe para quién es el enlace.").max(120),
  days: z.enum(["7", "30", "90"]),
  scope: z.enum(["book", "sections"]),
  sectionIds: z.array(z.string().uuid()).max(500),
});

export async function createShareLinkAction(
  _previous: ShareActionState,
  formData: FormData,
): Promise<ShareActionState> {
  let context: RequestContext;
  try {
    context = await assertServerActionOrigin();
  } catch {
    return errorState("No se ha podido validar la solicitud.");
  }

  const session = await getSession();
  if (!session || !canPerform(session.workspace.role, "export:create"))
    return errorState("No tienes permisos para compartir este libro.");

  const parsed = createSchema.safeParse({
    bookId: formValue(formData, "bookId"),
    label: formValue(formData, "label"),
    days: formValue(formData, "days"),
    scope: formValue(formData, "scope"),
    sectionIds: formData.getAll("section"),
  });
  if (!parsed.success)
    return errorState(parsed.error.issues[0]?.message ?? "Revisa los datos del enlace.");

  const { bookId, label, days, scope } = parsed.data;
  const requested = scope === "sections" ? [...new Set(parsed.data.sectionIds)] : [];
  // Ante una selección contradictoria se comparte de menos, nunca de más.
  if (scope === "book" && parsed.data.sectionIds.length > 0)
    return errorState("Confirma si compartes el libro entero o solo algunos capítulos.");
  if (scope === "sections" && requested.length === 0)
    return errorState("Elige al menos un capítulo o comparte el libro entero.");

  try {
    const now = new Date();
    const book = await prisma.book.findFirst({
      where: { id: bookId, workspaceId: session.workspace.id, deletedAt: null },
      select: { id: true },
    });
    if (!book) return errorState("El libro no existe.");

    const [active, valid] = await Promise.all([
      prisma.bookShareLink.count({ where: { bookId, revokedAt: null, expiresAt: { gt: now } } }),
      prisma.bookSection.count({ where: { bookId, deletedAt: null, id: { in: requested } } }),
    ]);
    if (active >= MAX_ACTIVE_LINKS)
      return errorState(`Ya hay ${MAX_ACTIVE_LINKS} enlaces activos. Anula alguno antes.`);
    // Un identificador ajeno nunca debe convertir la selección en «libro entero».
    if (valid !== requested.length)
      return errorState("Algún capítulo ya no existe. Recarga la página.");

    const token = generateToken();
    const link = await prisma.bookShareLink.create({
      data: {
        bookId,
        createdById: session.user.id,
        label,
        tokenHash: hashToken(token),
        sectionIds: requested,
        expiresAt: new Date(now.getTime() + Number(days) * DAY_MS),
      },
      select: { id: true },
    });
    await writeAuditLog(
      {
        action: "BOOK_SHARE_CREATED",
        entityType: "BookShareLink",
        entityId: link.id,
        workspaceId: session.workspace.id,
        actorId: session.user.id,
        metadata: { bookId, days, sections: requested.length },
      },
      context,
    );
    revalidatePath(`/books/${bookId}/compartir`);

    return { ...successState("Enlace creado."), sharePath: `/lectura/${token}` };
  } catch (error) {
    logActionError("sharing.create_error", context, error);
    return errorState("No se ha podido crear el enlace. Inténtalo otra vez.");
  }
}

export async function revokeShareLinkAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  let context: RequestContext;
  try {
    context = await assertServerActionOrigin();
  } catch {
    return errorState("No se ha podido validar la solicitud.");
  }

  const session = await getSession();
  if (!session || !canPerform(session.workspace.role, "export:create"))
    return errorState("No tienes permisos para anular este enlace.");

  const id = z.string().uuid().safeParse(formValue(formData, "id"));
  if (!id.success) return errorState("El enlace no existe.");

  try {
    const link = await prisma.bookShareLink.findFirst({
      where: { id: id.data, book: { workspaceId: session.workspace.id } },
      select: { id: true, bookId: true },
    });
    if (!link) return errorState("El enlace no existe.");

    await prisma.bookShareLink.updateMany({
      where: { id: link.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await writeAuditLog(
      {
        action: "BOOK_SHARE_REVOKED",
        entityType: "BookShareLink",
        entityId: link.id,
        workspaceId: session.workspace.id,
        actorId: session.user.id,
        metadata: { bookId: link.bookId },
      },
      context,
    );
    revalidatePath(`/books/${link.bookId}/compartir`);

    return successState("Enlace anulado.");
  } catch (error) {
    logActionError("sharing.revoke_error", context, error);
    return errorState("No se ha podido anular el enlace. Inténtalo otra vez.");
  }
}
