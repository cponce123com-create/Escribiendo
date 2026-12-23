"use server";

import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth/session";
import { assertServerActionOrigin } from "@/lib/security/request-context";
import { storyBookExists } from "./action-helpers";
import { buildStoryBibleMarkdown } from "./bible-markdown";
import { loadCast } from "./cast-query";
import { detectEntityMentions } from "./entity-mentions";
import {
  CAST_GROUPS,
  CHARACTER_RELATION_LABELS,
  PLAN_KIND_LABELS,
  PLAN_STATUS_LABELS,
  WORLD_KIND_LABELS,
} from "./labels";

/**
 * Biblia de la historia en Markdown.
 *
 * Devuelve el texto y el nombre del archivo; el navegador lo descarga. No crea
 * un trabajo de exportación: la biblia no es un artefacto de edición y no
 * necesita firma, almacenamiento ni retención.
 */
export type BibleExportResponse =
  { ok: true; filename: string; content: string } | { ok: false; error: string };

function fileSlug(title: string): string {
  const slug = title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/gu, "")
    .toLocaleLowerCase("es")
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "");

  return slug.length > 0 ? slug : "biblia";
}

export async function exportStoryBibleMarkdown(bookId: string): Promise<BibleExportResponse> {
  try {
    await assertServerActionOrigin();
  } catch {
    return { ok: false, error: "No se ha podido validar la solicitud." };
  }

  const session = await getSession();

  if (!session) {
    return { ok: false, error: "Inicia sesión para continuar." };
  }

  if (!(await storyBookExists(session, bookId))) {
    return { ok: false, error: "El libro no existe en este espacio de trabajo." };
  }

  const workspaceId = session.workspace.id;

  const [book, { characters, sections, reading }, worlds, relations, planItems] = await Promise.all(
    [
      prisma.book.findUnique({ where: { id: bookId }, select: { title: true } }),
      loadCast(workspaceId, bookId),
      prisma.storyWorld.findMany({
        where: { workspaceId, bookId, deletedAt: null },
        select: { id: true, name: true, aliases: true, kind: true, summary: true },
        orderBy: { name: "asc" },
      }),
      prisma.storyCharacterRelation.findMany({
        where: {
          workspaceId,
          bookId,
          source: { deletedAt: null },
          target: { deletedAt: null },
        },
        select: {
          kind: true,
          description: true,
          source: { select: { id: true, name: true } },
          target: { select: { id: true, name: true } },
        },
      }),
      prisma.storyPlanItem.findMany({
        where: { workspaceId, bookId, deletedAt: null },
        select: {
          title: true,
          kind: true,
          status: true,
          summary: true,
          goal: true,
          conflict: true,
          outcome: true,
          sectionId: true,
        },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      }),
    ],
  );

  const byId = new Map(characters.map((character) => [character.id, character]));
  const nameOf = (id: string) => byId.get(id)?.name ?? "";
  const titleOf = new Map(sections.map((section) => [section.id, section.title]));

  // Un papel puesto por el autor manda; «Otro» es la ausencia de papel.
  const cast = reading.members.map((member) => ({
    member,
    character: byId.get(member.id)!,
    role: member.role === "OTHER" ? (member.suggestedRole ?? "OTHER") : member.role,
    proposed: member.role === "OTHER" && member.suggestedRole !== null,
  }));
  const orderedCast = CAST_GROUPS.flatMap(({ role, title }) =>
    cast.filter((item) => item.role === role).map((item) => ({ ...item, group: title })),
  );

  const inSection = new Map<string, string[]>();
  for (const { member } of orderedCast)
    for (const id of member.sectionIds)
      inSection.set(id, [...(inSection.get(id) ?? []), member.name]);

  // Los capítulos del plan son los mismos del manuscrito: se leen una sola vez.
  const plain = (title: string) => title.trim().toLocaleLowerCase("es");
  const linked = new Map<string, (typeof planItems)[number]>(),
    loose: typeof planItems = [];
  for (const item of planItems) {
    const target = item.sectionId
      ? sections.find((section) => section.id === item.sectionId)
      : sections.find(
          (section) => plain(section.title) === plain(item.title) && !linked.has(section.id),
        );
    if (target && !linked.has(target.id)) linked.set(target.id, item);
    else loose.push(item);
  }

  const knownPairs = new Set(
    relations.map((r) => `${[r.source.id, r.target.id].sort().join("|")}|${r.kind}`),
  );
  const mentionedWorlds = new Set(
    detectEntityMentions(
      worlds.map((world) => ({ ...world, kind: "WORLD" as const })),
      sections.map((section, index) => ({ ...section, order: index + 1 })),
    ).map((proposal) => proposal.entityId),
  );
  const present = (label: string, value: string | null) =>
    value?.trim() ? [{ label, value }] : [];

  const content = buildStoryBibleMarkdown({
    bookTitle: book?.title ?? "Libro",
    firstPerson: reading.firstPerson,
    characters: orderedCast.map(({ member, character, group, proposed }) => ({
      name: character.name,
      aliases: character.aliases,
      group,
      proposed,
      mentions: member.mentions,
      speaks: member.speaks,
      chapters: member.sectionIds.length,
      first: titleOf.get(member.sectionIds[0] ?? "") ?? null,
      last: titleOf.get(member.sectionIds.at(-1) ?? "") ?? null,
      together: member.together.slice(0, 3).map((other) => nameOf(other.id)),
      details: [
        ...present("En una línea", character.summary),
        ...present("Edad", character.age),
        ...present("Oficio", character.occupation),
        ...present("Descripción", character.description),
        ...present("Personalidad", character.personality),
        ...present("Motivación", character.motivation),
        ...present("Conflicto", character.conflict),
        ...present("Arco", character.arc),
        ...present("Notas", character.notes),
      ],
    })),
    chapters: sections.map((section) => {
      const plan = linked.get(section.id);
      return {
        title: section.title,
        isPart: section.type === "PART",
        words: section.wordCount,
        statusLabel: plan ? PLAN_STATUS_LABELS[plan.status] : null,
        cast: inSection.get(section.id) ?? [],
        notes: plan
          ? [
              ...present("Resumen", plan.summary),
              ...present("Objetivo", plan.goal),
              ...present("Conflicto", plan.conflict),
              ...present("Desenlace", plan.outcome),
            ]
          : [],
      };
    }),
    worlds: worlds.map((world) => ({
      name: world.name,
      aliases: world.aliases,
      labelTitle: "Tipo",
      label: WORLD_KIND_LABELS[world.kind],
      summary: world.summary,
    })),
    planItems: loose.map((item) => ({
      title: item.title,
      kindLabel: PLAN_KIND_LABELS[item.kind],
      statusLabel: PLAN_STATUS_LABELS[item.status],
      summary: item.summary,
    })),
    relations: relations.map((relation) => ({
      from: relation.source.name,
      to: relation.target.name,
      label: CHARACTER_RELATION_LABELS[relation.kind],
      description: relation.description,
    })),
    foundRelations: reading.relations
      .filter(
        (item) =>
          item.certain &&
          !knownPairs.has(`${[item.fromId, item.toId].sort().join("|")}|${item.kind}`),
      )
      .map((item) => ({
        from: nameOf(item.fromId),
        to: nameOf(item.toId),
        label: item.label,
        chapter: item.sectionTitle,
        excerpt: item.excerpt,
      })),
    duplicates: reading.duplicates.map((pair) => ({
      keep: nameOf(pair.keepId),
      join: nameOf(pair.joinId),
      reason: pair.reason,
    })),
    missing: [
      ...reading.members.filter((member) => !member.mentions).map((member) => member.name),
      ...worlds.filter((world) => !mentionedWorlds.has(world.id)).map((world) => world.name),
    ],
  });

  return {
    ok: true,
    filename: `${fileSlug(book?.title ?? "libro")}-biblia.md`,
    content,
  };
}
