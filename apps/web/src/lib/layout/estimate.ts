"use server";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { assertCanPerform } from "@/lib/books/permissions";
import { prisma } from "@/lib/db";
import { assertServerActionOrigin } from "@/lib/security/request-context";
import { designSchema } from "./edition-merge";
import { applyBookDesign, getTemplate, getBookEdition } from "./profiles";
import { buildPreview } from "./preview";
import { assertPreviewRate } from "./preview-rate";
import { trimPage } from "./trim";

export async function estimatePages(bookId: string, input: unknown) {
  await assertServerActionOrigin();
  const session = await requireSession();
  assertCanPerform(session.workspace.role, "layout:manage");
  assertPreviewRate(session.user.id);
  const design = designSchema.parse(input);
  const book = await prisma.book.findFirst({
    where: {
      id: z.string().uuid().parse(bookId),
      workspaceId: session.workspace.id,
      deletedAt: null,
    },
    select: { title: true },
  });
  if (!book) return null;
  const template = await getTemplate(session, design.style);
  if (!template || (design.size.includes("~") && template.slug !== "novela-auvernia")) return null;
  const page = trimPage(template.page, design.size);
  if (!page) return null;
  const edition = await getBookEdition(session, bookId);
  const old = edition?.settings;
  const settings = {
    ...(old && typeof old === "object" && !Array.isArray(old) ? old : {}),
    control: design.control ?? "editorial",
    reading: design.reading ?? "template",
    omitRepeatedChapters: design.omitRepeatedChapters ?? true,
    balanced: design.balanced,
    overrides: design.overrides,
    ornament: design.ornament,
    sceneMark: design.scene,
    chapterStyle: design.chapter,
    trim: design.size,
  };
  // Componer el manuscrito guardado sin enviar su contenido al cliente.
  const preview = await buildPreview(session, bookId, {
    bookTitle: book.title,
    tocOnly: true,
    trial: {
      template: applyBookDesign(template, settings)!,
      settings,
      profile: {
        ...page,
        id: "trial",
        name: template.name,
        isDefault: false,
        usedBy: 0,
        typography: template.config.typography,
      },
    },
  });
  return preview?.pageCount ?? null;
}
