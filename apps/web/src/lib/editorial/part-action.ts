"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  countWordsInDocument,
  parseTiptapDocument,
  type TiptapNode,
} from "@escribiendo/book-schema";
import type { Prisma } from "@escribiendo/database";
import { requireSession } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/auth/audit";
import { assertServerActionOrigin } from "@/lib/security/request-context";
import { assertCanPerform } from "@/lib/books/permissions";
import { recomputeBookTotals } from "@/lib/books/statistics";
import { prisma } from "@/lib/db";
import { prepareTitleLogo } from "@escribiendo/export-engine";
import { LOGO_ALT, MAX_LOGO_BYTES, logoFormats, titlePageContent } from "./title-page";
import { settingsRecord } from "./template-settings";
import { isPart, type WritablePart, partLabels, partTypes, partParagraphs } from "./simple-parts";

export async function savePart(input: {
  bookId: string;
  part: WritablePart;
  include: boolean;
  version: number;
  id: string | null;
  lines: string[];
  logoFile?: File | null;
  logoWidth?: number;
}) {
  const context = await assertServerActionOrigin();
  const session = await requireSession();
  const data = z
    .object({
      bookId: z.string().uuid(),
      part: z.custom<WritablePart>((v) => isPart(v) && v !== "toc"),
      include: z.boolean(),
      version: z.number().int().nonnegative(),
      id: z.string().uuid().nullable(),
      logoFile: z.instanceof(File).nullable().optional(),
      logoWidth: z.number().int().min(10).max(100).optional(),
      lines: z.array(z.string().max(10000)).max(500),
    })
    .safeParse(input);
  if (
    !data.success ||
    (data.data.part !== "title" && !data.data.lines.join("").trim()) ||
    data.data.lines.join("").length > 50000
  )
    return { error: "Revisa el contenido y su extensión." };
  const { bookId, part, id, version, lines, include } = data.data;
  const type = partTypes[part];
  const workspaceId = session.workspace.id;
  assertCanPerform(session.workspace.role, id ? "section:update" : "section:create");
  if (part === "legal") assertCanPerform(session.workspace.role, "layout:manage");
  const { logoFile, logoWidth } = data.data;
  if (part !== "title" && (logoFile !== undefined || logoWidth !== undefined))
    return { error: "Sección incorrecta." };
  let logo: TiptapNode | undefined;
  if (logoFile) {
    if (!logoFormats.includes(logoFile.type) || logoFile.size > MAX_LOGO_BYTES)
      return { error: "Usa un archivo PNG, JPG o WebP de hasta 4 MB." };
    if (
      !(await prisma.book.findFirst({
        where: { id: bookId, workspaceId, deletedAt: null },
        select: { id: true },
      }))
    )
      return { error: "Libro no disponible." };
    const image = await prepareTitleLogo(new Uint8Array(await logoFile.arrayBuffer()));
    if (!image)
      return { error: "No se pudo leer el logotipo. Revisa el formato o reduce sus dimensiones." };
    logo = {
      type: "image",
      attrs: { ...image, alt: LOGO_ALT, alignment: "center", widthPercent: logoWidth ?? 24 },
    };
  }
  try {
    const result = await prisma.$transaction(
      async (tx) => {
        const book = await tx.book.findFirstOrThrow({
          where: { id: bookId, workspaceId, deletedAt: null },
          select: { id: true },
        });
        const where = { bookId: book.id, type, deletedAt: null };
        const old = await tx.bookSection.findFirst({
          where: { ...where, ...(id ? { id } : {}) },
          select: { id: true, title: true, version: true, content: true },
        });
        if ((old?.id ?? null) !== id || (old?.version ?? 0) !== version)
          throw new Error("CONFLICT");
        const nodes = old ? parseTiptapDocument(old.content).content : [];
        const document = parseTiptapDocument({
          type: "doc",
          content:
            part === "title"
              ? titlePageContent(nodes, lines, logoFile === null ? null : logo, logoWidth)
              : partParagraphs(lines, nodes),
        });
        if (
          part === "title" &&
          !document.content.some((node) => node.type !== "paragraph" || node.content?.length)
        )
          throw new Error("EMPTY");
        const content = document as unknown as Prisma.InputJsonValue;
        const wordCount = countWordsInDocument(document);
        const next = { content, wordCount, version: version + 1 };
        if (!old && part === "title") {
          await tx.bookSection.updateMany({
            where: { bookId, parentId: null, deletedAt: null },
            data: { sortOrder: { increment: 1 } },
          });
        }
        const last =
          old || part === "title"
            ? null
            : await tx.bookSection.aggregate({
                where: { bookId, parentId: null, deletedAt: null },
                _max: { sortOrder: true },
              });
        const section = old
          ? await tx.bookSection.update({
              where: { id: old.id, version },
              data: { ...next, includeInExport: include },
              select: { id: true, title: true },
            })
          : await tx.bookSection.create({
              data: {
                bookId,
                type,
                title: partLabels[part],
                sortOrder: part === "title" ? 0 : (last?._max.sortOrder ?? -1) + 1,
                includeInExport: include,
                ...next,
                showTitle: ["thanks", "notes", "bio", "books"].includes(part),
                showInToc: false,
                pageBreakBefore: true,
              },
              select: { id: true, title: true },
            });
        await tx.sectionRevision.create({
          data: {
            ...next,
            sectionId: section.id,
            title: section.title,
            createdById: session.user.id,
            reason: "MANUAL",
          },
        });
        if (part === "legal") {
          const edition = await tx.bookEdition.findFirst({
            where: { bookId },
            orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
            select: { id: true, settings: true },
          });
          if (edition)
            await tx.bookEdition.update({
              where: { id: edition.id },
              data: {
                settings: {
                  ...settingsRecord(edition.settings),
                  legalPageMode: include ? "MANUAL" : "DISABLED",
                  legalPageSectionId: section.id,
                } as Prisma.InputJsonObject,
              },
            });
          const rows = await tx.editorialMatter.findMany({
            where: { bookId, kind: "COPYRIGHT", deletedAt: null },
            select: { id: true, data: true },
          });
          const row = rows.find((r) => settingsRecord(r.data).editionId === edition?.id);
          const matter = {
            sectionId: section.id,
            enabled: include,
            includeInExport: include,
            mode: include ? ("MANUAL" as const) : ("DISABLED" as const),
          };
          if (row) await tx.editorialMatter.update({ where: { id: row.id }, data: matter });
          else
            await tx.editorialMatter.create({
              data: {
                bookId,
                kind: "COPYRIGHT",
                ...matter,
                showInToc: false,
                data: edition ? { editionId: edition.id } : {},
              },
            });
        }
        await recomputeBookTotals(tx, bookId);
        return { id: section.id, version: next.version };
      },
      { isolationLevel: "Serializable" },
    );
    await writeAuditLog(
      {
        action: id ? "BOOK_SECTION_SAVED" : "BOOK_SECTION_CREATED",
        entityType: "BookSection",
        entityId: result.id,
        workspaceId,
        actorId: session.user.id,
        metadata: { type },
      },
      context,
    );
    revalidatePath(`/books/${bookId}`, "layout");
    return result;
  } catch {
    return {
      error: "No se guardó. Comprueba si hay una versión más reciente antes de reintentar.",
    };
  }
}
