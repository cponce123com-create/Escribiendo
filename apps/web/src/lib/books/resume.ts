"use server";
import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth/session";
import { getLastEditedSectionId, getSectionTree } from "./queries";
import { flattenSectionTree } from "./section-tree";
import { z } from "zod";

export async function resumeBook(data: FormData) {
  const session = await requireSession();
  const book = z.string().uuid().parse(data.get("bookId"));
  const nodes = flattenSectionTree(await getSectionTree(session, book));
  const target =
    nodes.find((n) => n.id === data.get("origin"))?.id ??
    (await getLastEditedSectionId(session, book)) ??
    nodes.find((n) => n.type === "CHAPTER")?.id ??
    nodes[0]?.id;
  redirect(target ? `/books/${book}/sections/${target}` : `/books/${book}/partes?tipo=legal`);
}
