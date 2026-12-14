"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { countWordsInDocument, parseTiptapDocument } from "@escribiendo/book-schema";
import type { Prisma } from "@escribiendo/database";
import { requireSession } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/auth/audit";
import { assertServerActionOrigin } from "@/lib/security/request-context";
import { assertCanPerform } from "@/lib/books/permissions";
import { recomputeBookTotals } from "@/lib/books/statistics";
import { prisma } from "@/lib/db";
import { settingsRecord } from "./template-settings";
import { isPart, type WritablePart, partLabels, partTypes, partParagraphs } from "./simple-parts";

export async function savePart(input: {
  bookId: string;
  part: WritablePart;
  include: boolean;
  version: number;
  id: string | null;
  lines: string[];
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
      lines: z.array(z.string().max(10000)).max(500),
    })
    .safeParse(input);
  if (!data.success || !data.data.lines.join("").trim() || data.data.lines.join("").length > 50000)
    return { error: "Revisa el contenido y su extensión." };
  const { bookId, part, id, version, lines, include } = data.data;
  const type = partTypes[part];
  const workspaceId = session.workspace.id;
  assertCanPerform(session.workspace.role, id ? "section:update" : "section:create");
  if (part === "legal") assertCanPerform(session.workspace.role, "layout:manage");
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
          content: partParagraphs(lines, nodes),
        });
        const content = document as unknown as Prisma.InputJsonValue;
        const wordCount = countWordsInDocument(document);
        const next = { content, wordCount, version: version + 1 };
        const last = old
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
                sortOrder: (last?._max.sortOrder ?? -1) + 1,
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
