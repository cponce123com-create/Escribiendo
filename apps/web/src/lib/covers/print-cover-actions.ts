"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prepareTitleLogo } from "@escribiendo/export-engine";
import { validateIsbn } from "@escribiendo/templates";
import { writeAuditLog } from "@/lib/auth/audit";
import { requireSession } from "@/lib/auth/session";
import { canPerform } from "@/lib/books/permissions";
import { withSerializableRetry } from "@/lib/books/serializable";
import { prisma } from "@/lib/db";
import { logoFormats, MAX_LOGO_BYTES } from "@/lib/editorial/title-page";
import { legalFieldsSchema, settingsRecord } from "@/lib/editorial/template-settings";
import { toSafeErrorMessage } from "@/lib/errors";
import { assertPreviewRate } from "@/lib/layout/preview-rate";
import { logger } from "@/lib/logger";
import { assertServerActionOrigin } from "@/lib/security/request-context";
import {
  coverPicturePrefix,
  loadPrintCoverSource,
  printCoverView,
  type CoverPictureRef,
  type PrintCoverView,
} from "./print-cover-data";
import { printCoverChanges, printCoverSettingsSchema } from "./print-cover-settings";

type Result<T> =
  | ({ ok: true } & T)
  /** `retry`: el fallo es pasajero y conviene volver a intentarlo. */
  | { ok: false; error: string; retry?: boolean };

const updateSchema = z.object({
  bookId: z.string().uuid(),
  settings: printCoverSettingsSchema,
  isbn: z.string().max(40, "El ISBN es demasiado largo."),
});

/**
 * Guarda los datos de la cubierta y devuelve cómo queda.
 *
 * El ISBN es el de la página legal: se guarda en el mismo sitio y solo cuando
 * es válido, porque uno a medias impediría exportar el libro.
 */
export async function updatePrintCover(
  input: unknown,
): Promise<Result<{ view: PrintCoverView; saved: boolean }>> {
  try {
    await assertServerActionOrigin();
    const session = await requireSession();
    if (!canPerform(session.workspace.role, "export:create"))
      return { ok: false, error: "No tienes permisos para preparar la cubierta." };
    const parsed = updateSchema.safeParse(input);
    if (!parsed.success)
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Revisa los datos." };
    assertPreviewRate(session.user.id);

    const { bookId, settings } = parsed.data;
    const isbn = parsed.data.isbn.trim();
    const source = await loadPrintCoverSource(session, bookId);
    if (typeof source === "string")
      return { ok: false, error: "Elige primero un estilo y un tamaño en Maquetación." };

    const canSave = canPerform(session.workspace.role, "layout:manage");
    const isbnChanged = isbn !== source.isbn.trim() && (isbn === "" || validateIsbn(isbn).valid);

    if (canSave) {
      await withSerializableRetry(() =>
        prisma.$transaction(
          async (transaction) => {
            const edition = await transaction.bookEdition.findFirstOrThrow({
              where: { bookId, book: { workspaceId: session.workspace.id, deletedAt: null } },
              orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
              select: { id: true, settings: true },
            });
            const current = settingsRecord(edition.settings);
            const legal = legalFieldsSchema.safeParse(current.legalPageFields ?? {});
            const next = {
              ...current,
              printCover: printCoverChanges(settings, source.defaults),
              ...(isbnChanged
                ? { legalPageFields: { ...(legal.success ? legal.data : {}), isbn } }
                : {}),
            };
            await transaction.bookEdition.update({
              where: { id: edition.id },
              data: { settings: JSON.parse(JSON.stringify(next)) },
            });
          },
          { isolationLevel: "Serializable" },
        ),
      );
      if (isbnChanged)
        for (const path of ["/edicion", "/preview", "/export"])
          revalidatePath(`/books/${bookId}${path}`);
    }

    // La muestra usa lo que hay escrito, aunque el ISBN aún no sea válido.
    const view = await printCoverView({ ...source, isbn }, settings);
    return { ok: true, view, saved: canSave };
  } catch (error) {
    logger.error("covers.print_cover_update_error", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return {
      ok: false,
      error: toSafeErrorMessage(error, "No se pudo guardar. Se reintentará en unos segundos."),
      retry: true,
    };
  }
}

const pictureSchema = z.object({
  bookId: z.string().uuid(),
  role: z.enum(["logo", "photo"]),
});

/** Sube, cambia o quita el logotipo o la foto del autor. */
export async function savePrintCoverPicture(
  form: FormData,
): Promise<Result<{ picture: CoverPictureRef | null }>> {
  try {
    const context = await assertServerActionOrigin();
    const session = await requireSession();
    if (!canPerform(session.workspace.role, "layout:manage"))
      return { ok: false, error: "No tienes permisos para cambiar la cubierta." };
    const parsed = pictureSchema.safeParse({ bookId: form.get("bookId"), role: form.get("role") });
    if (!parsed.success) return { ok: false, error: "La solicitud no es válida." };
    const { bookId, role } = parsed.data;
    const book = await prisma.book.findFirst({
      where: { id: bookId, workspaceId: session.workspace.id, deletedAt: null },
      select: { id: true },
    });
    if (!book) return { ok: false, error: "El libro no existe." };

    const file = form.get("file");
    let image: Awaited<ReturnType<typeof prepareTitleLogo>> = null;

    if (file instanceof File) {
      if (!logoFormats.includes(file.type) || !file.size || file.size > MAX_LOGO_BYTES)
        return { ok: false, error: "Usa un archivo PNG, JPG o WebP de hasta 4 MB." };
      image = await prepareTitleLogo(new Uint8Array(await file.arrayBuffer()));
      if (!image)
        return { ok: false, error: "No se pudo leer la imagen. Prueba con una más pequeña." };
    }

    await prisma.$transaction(async (transaction) => {
      // Van dentro de la base de datos: la anterior se borra para no acumularlas.
      const previous = {
        workspaceId: session.workspace.id,
        provider: "EMBEDDED_JPEG" as const,
        publicId: { startsWith: coverPicturePrefix(bookId, role) },
      };
      await transaction.bookAsset.deleteMany({ where: { bookId, asset: previous } });
      await transaction.asset.deleteMany({ where: previous });
      if (image)
        await transaction.asset.create({
          data: {
            workspaceId: session.workspace.id,
            createdById: session.user.id,
            provider: "EMBEDDED_JPEG",
            publicId: `${coverPicturePrefix(bookId, role)}${randomUUID()}`,
            secureUrl: image.src,
            format: "jpg",
            width: image.widthPx,
            height: image.heightPx,
            bookLinks: { create: { bookId, kind: "OTHER" } },
          },
        });
    });
    await writeAuditLog(
      {
        action: "PRINT_COVER_PICTURE_UPDATED",
        entityType: "Book",
        entityId: bookId,
        workspaceId: session.workspace.id,
        actorId: session.user.id,
        metadata: { role, removed: image === null },
      },
      context,
    );

    return {
      ok: true,
      picture: image ? { url: image.src, width: image.widthPx, height: image.heightPx } : null,
    };
  } catch (error) {
    logger.error("covers.print_cover_picture_error", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return { ok: false, error: toSafeErrorMessage(error, "No se pudo guardar la imagen.") };
  }
}
