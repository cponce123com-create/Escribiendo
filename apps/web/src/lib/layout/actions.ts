"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { tocDepthSchema } from "@escribiendo/templates";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/auth/audit";
import { assertServerActionOrigin, type RequestContext } from "@/lib/security/request-context";
import { logActionError } from "@/lib/action-logging";
import { errorState, formValue, successState } from "@/lib/form-helpers";
import type { ActionState } from "@/lib/action-state";
import { assertCanPerform } from "@/lib/books/permissions";
import { ensureTemplateProfile, getBookEdition, getTemplate } from "@/lib/layout/profiles";
import { validateLayoutGeometry } from "@escribiendo/editorial-engine";
import { designSchema, editionDesign, mergeDesign } from "./edition-merge";
import { withSerializableRetry } from "@/lib/books/serializable";
import { trimPage } from "./trim";
import { editionDecorationSchema } from "./decoration";

/**
 * Perfiles de página, plantillas y ediciones.
 *
 * La geometría se valida con el motor de maquetación antes de escribir: un
 * perfil con márgenes que no dejan área de texto no debe poder guardarse.
 */

const uuidSchema = z.string().uuid("El identificador no es válido.");

const profileSchema = z.object({
  name: z.string().trim().min(1, "El nombre es obligatorio.").max(160),
  format: z.enum(["A4", "A5", "B5", "INCH_5X8", "INCH_5_5X8_5", "INCH_6X9", "POCKET", "CUSTOM"]),
  pageWidthMm: z.coerce.number().min(1).max(600),
  pageHeightMm: z.coerce.number().min(1).max(600),
  marginTopMm: z.coerce.number().min(0).max(200),
  marginBottomMm: z.coerce.number().min(0).max(200),
  marginInnerMm: z.coerce.number().min(0).max(200),
  marginOuterMm: z.coerce.number().min(0).max(200),
  gutterMm: z.coerce.number().min(0).max(200),
  bleedMm: z.coerce.number().min(0).max(200),
  headerDistanceMm: z.coerce.number().min(0).max(200),
  footerDistanceMm: z.coerce.number().min(0).max(200),
  mirrorMargins: z.coerce.boolean(),
  showPageNumbers: z.coerce.boolean(),
  chapterStartsRecto: z.coerce.boolean(),
});

/**
 * Distancias de encabezado y pie por defecto.
 *
 * Un campo vacío no puede convertirse en cero: el folio quedaría encima del
 * borde de la hoja y se cortaría al imprimir.
 */
const DEFAULT_HEADER_DISTANCE_MM = 8;
const DEFAULT_FOOTER_DISTANCE_MM = 8;

/** Los campos de un `FormData` que representan una casilla marcada. */
function checkbox(formData: FormData, key: string): boolean {
  return formValue(formData, key) === "on" || formValue(formData, key) === "true";
}

/**
 * Traduce los avisos de la geometría a errores de formulario.
 *
 * Los errores bloquean el guardado; los avisos no, pero se devuelven para
 * que quien edita los vea.
 */
function geometryIssues(input: z.infer<typeof profileSchema>): {
  errors: string[];
  warnings: string[];
} {
  const result = validateLayoutGeometry({
    pageWidthMm: input.pageWidthMm,
    pageHeightMm: input.pageHeightMm,
    marginTopMm: input.marginTopMm,
    marginBottomMm: input.marginBottomMm,
    marginInnerMm: input.marginInnerMm,
    marginOuterMm: input.marginOuterMm,
    gutterMm: input.gutterMm,
    bleedMm: input.bleedMm,
    headerDistanceMm: input.headerDistanceMm,
    footerDistanceMm: input.footerDistanceMm,
  });

  return {
    errors: result.issues
      .filter((issue) => issue.severity === "error")
      .map((issue) => issue.message),
    warnings: result.issues
      .filter((issue) => issue.severity === "warning")
      .map((issue) => issue.message),
  };
}

function parseProfile(formData: FormData): ReturnType<typeof profileSchema.safeParse> {
  return profileSchema.safeParse({
    name: formValue(formData, "name"),
    format: formValue(formData, "format"),
    pageWidthMm: formValue(formData, "pageWidthMm"),
    pageHeightMm: formValue(formData, "pageHeightMm"),
    marginTopMm: formValue(formData, "marginTopMm"),
    marginBottomMm: formValue(formData, "marginBottomMm"),
    marginInnerMm: formValue(formData, "marginInnerMm"),
    marginOuterMm: formValue(formData, "marginOuterMm"),
    gutterMm: formValue(formData, "gutterMm"),
    bleedMm: formValue(formData, "bleedMm"),
    headerDistanceMm:
      formValue(formData, "headerDistanceMm") === ""
        ? DEFAULT_HEADER_DISTANCE_MM
        : formValue(formData, "headerDistanceMm"),
    footerDistanceMm:
      formValue(formData, "footerDistanceMm") === ""
        ? DEFAULT_FOOTER_DISTANCE_MM
        : formValue(formData, "footerDistanceMm"),
    mirrorMargins: checkbox(formData, "mirrorMargins"),
    showPageNumbers: checkbox(formData, "showPageNumbers"),
    chapterStartsRecto: checkbox(formData, "chapterStartsRecto"),
  });
}

export async function createLayoutProfileAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  let context: RequestContext | undefined;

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
    assertCanPerform(session.workspace.role, "layout:manage");
  } catch {
    return errorState("No tienes permisos para gestionar la maquetación.");
  }

  const parsed = parseProfile(formData);

  if (!parsed.success) {
    return errorState(parsed.error.issues[0]?.message ?? "El perfil no es válido.");
  }

  const { errors, warnings } = geometryIssues(parsed.data);

  if (errors.length > 0) {
    return errorState(errors[0] ?? "La geometría de la página no es válida.");
  }

  try {
    await prisma.layoutProfile.create({
      data: {
        workspaceId: session.workspace.id,
        name: parsed.data.name,
        format: parsed.data.format,
        pageWidthMm: parsed.data.pageWidthMm,
        pageHeightMm: parsed.data.pageHeightMm,
        marginTopMm: parsed.data.marginTopMm,
        marginBottomMm: parsed.data.marginBottomMm,
        marginInnerMm: parsed.data.marginInnerMm,
        marginOuterMm: parsed.data.marginOuterMm,
        gutterMm: parsed.data.gutterMm,
        bleedMm: parsed.data.bleedMm,
        headerDistanceMm: parsed.data.headerDistanceMm,
        footerDistanceMm: parsed.data.footerDistanceMm,
        mirrorMargins: parsed.data.mirrorMargins,
        showPageNumbers: parsed.data.showPageNumbers,
        chapterStartsRecto: parsed.data.chapterStartsRecto,
      },
    });
  } catch (error) {
    logActionError("layout.profile_create_error", context, error);
    return errorState("No se ha podido guardar el perfil de página.");
  }

  await writeAuditLog(
    {
      action: "LAYOUT_PROFILE_CREATED",
      entityType: "LayoutProfile",
      workspaceId: session.workspace.id,
      actorId: session.user.id,
      metadata: { name: parsed.data.name, format: parsed.data.format },
    },
    context,
  );

  revalidatePath("/books");

  // Al terminar se vuelve a la maquetación del libro, que es donde está la
  // lista de perfiles.
  const bookId = uuidSchema.safeParse(formValue(formData, "bookId"));

  if (bookId.success) {
    redirect(`/books/${bookId.data}/layout?aviso=creado`);
  }

  return successState(
    warnings.length > 0
      ? `Perfil guardado. Revisa: ${warnings.join(" ")}`
      : "Perfil de página guardado.",
  );
}

export async function updateLayoutProfileAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  let context: RequestContext | undefined;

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
    assertCanPerform(session.workspace.role, "layout:manage");
  } catch {
    return errorState("No tienes permisos para gestionar la maquetación.");
  }

  const profileId = uuidSchema.safeParse(formValue(formData, "profileId"));

  if (!profileId.success) {
    return errorState("El perfil no es válido.");
  }

  const parsed = parseProfile(formData);

  if (!parsed.success) {
    return errorState(parsed.error.issues[0]?.message ?? "El perfil no es válido.");
  }

  const { errors, warnings } = geometryIssues(parsed.data);

  if (errors.length > 0) {
    return errorState(errors[0] ?? "La geometría de la página no es válida.");
  }

  try {
    // Una maqueta editada a mano pasa a ser un perfil propio. Cambiar de
    // tamaño en el asistente ya no debe sobrescribir sus ajustes.
    const result = await prisma.$transaction(
      async (tx) => {
        const where = { id: profileId.data, workspaceId: session.workspace.id, deletedAt: null };
        const current = await tx.layoutProfile.findFirst({
          where,
          select: { advancedConfig: true },
        });
        const config = current?.advancedConfig;
        const custom =
          config &&
          typeof config === "object" &&
          !Array.isArray(config) &&
          "generatedForBook" in config
            ? Object.fromEntries(
                Object.entries(config).filter(([key]) => key !== "generatedForBook"),
              )
            : undefined;
        return tx.layoutProfile.updateMany({
          where,
          data: {
            ...(custom ? { advancedConfig: custom } : {}),
            name: parsed.data.name,
            format: parsed.data.format,
            pageWidthMm: parsed.data.pageWidthMm,
            pageHeightMm: parsed.data.pageHeightMm,
            marginTopMm: parsed.data.marginTopMm,
            marginBottomMm: parsed.data.marginBottomMm,
            marginInnerMm: parsed.data.marginInnerMm,
            marginOuterMm: parsed.data.marginOuterMm,
            gutterMm: parsed.data.gutterMm,
            bleedMm: parsed.data.bleedMm,
            headerDistanceMm: parsed.data.headerDistanceMm,
            footerDistanceMm: parsed.data.footerDistanceMm,
            mirrorMargins: parsed.data.mirrorMargins,
            showPageNumbers: parsed.data.showPageNumbers,
            chapterStartsRecto: parsed.data.chapterStartsRecto,
          },
        });
      },
      { isolationLevel: "Serializable" },
    );

    if (result.count === 0) {
      return errorState("El perfil no existe en este espacio de trabajo.");
    }
  } catch (error) {
    logActionError("layout.profile_update_error", context, error);
    return errorState("No se ha podido guardar el perfil de página.");
  }

  await writeAuditLog(
    {
      action: "LAYOUT_PROFILE_UPDATED",
      entityType: "LayoutProfile",
      entityId: profileId.data,
      workspaceId: session.workspace.id,
      actorId: session.user.id,
    },
    context,
  );

  revalidatePath("/books");

  const bookId = uuidSchema.safeParse(formValue(formData, "bookId"));

  if (bookId.success) {
    redirect(`/books/${bookId.data}/layout?aviso=actualizado`);
  }

  return successState(
    warnings.length > 0
      ? `Perfil guardado. Revisa: ${warnings.join(" ")}`
      : "Perfil de página actualizado.",
  );
}

export async function deleteLayoutProfileAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  let context: RequestContext | undefined;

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
    assertCanPerform(session.workspace.role, "layout:manage");
  } catch {
    return errorState("No tienes permisos para gestionar la maquetación.");
  }

  const profileId = uuidSchema.safeParse(formValue(formData, "profileId"));

  if (!profileId.success) {
    return errorState("El perfil no es válido.");
  }

  const inUse = await prisma.bookEdition.count({
    where: { layoutProfileId: profileId.data },
  });

  if (inUse > 0) {
    return errorState(
      "El perfil está en uso por alguna edición. Asigna otro perfil a esas ediciones antes de eliminarlo.",
    );
  }

  try {
    const result = await prisma.layoutProfile.updateMany({
      where: { id: profileId.data, workspaceId: session.workspace.id, deletedAt: null },
      data: { deletedAt: new Date(), isDefault: false },
    });

    if (result.count === 0) {
      return errorState("El perfil no existe en este espacio de trabajo.");
    }
  } catch (error) {
    logActionError("layout.profile_delete_error", context, error);
    return errorState("No se ha podido eliminar el perfil de página.");
  }

  await writeAuditLog(
    {
      action: "LAYOUT_PROFILE_DELETED",
      entityType: "LayoutProfile",
      entityId: profileId.data,
      workspaceId: session.workspace.id,
      actorId: session.user.id,
    },
    context,
  );

  revalidatePath("/books");

  return successState("Perfil de página eliminado.");
}

/** Marca un perfil como el predeterminado del estudio. */
export async function setDefaultLayoutProfileAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  let context: RequestContext | undefined;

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
    assertCanPerform(session.workspace.role, "layout:manage");
  } catch {
    return errorState("No tienes permisos para gestionar la maquetación.");
  }

  const profileId = uuidSchema.safeParse(formValue(formData, "profileId"));

  if (!profileId.success) {
    return errorState("El perfil no es válido.");
  }

  const profile = await prisma.layoutProfile.findFirst({
    where: { id: profileId.data, workspaceId: session.workspace.id, deletedAt: null },
    select: { id: true },
  });

  if (!profile) {
    return errorState("El perfil no existe en este espacio de trabajo.");
  }

  try {
    // El índice parcial permite un solo perfil predeterminado por espacio
    // de trabajo: hay que quitar el anterior en la misma transacción.
    await prisma.$transaction([
      prisma.layoutProfile.updateMany({
        where: { workspaceId: session.workspace.id, isDefault: true },
        data: { isDefault: false },
      }),
      prisma.layoutProfile.update({
        where: { id: profile.id },
        data: { isDefault: true },
      }),
    ]);
  } catch (error) {
    logActionError("layout.profile_default_error", context, error);
    return errorState("No se ha podido marcar el perfil como predeterminado.");
  }

  revalidatePath("/books");

  return successState("Perfil predeterminado actualizado.");
}

/**
 * Aplica una plantilla a un libro.
 *
 * La plantilla lleva su geometría predeterminada: el perfil de página se
 * crea o se reutiliza a partir de ella, sin pedir medidas en el flujo
 * principal.
 */
export async function updateEditionAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  let context: RequestContext | undefined;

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
    assertCanPerform(session.workspace.role, "layout:manage");
  } catch {
    return errorState("No tienes permisos para gestionar la maquetación.");
  }

  const bookId = uuidSchema.safeParse(formValue(formData, "bookId"));

  if (!bookId.success) {
    return errorState("El libro no es válido.");
  }

  const book = await prisma.book.findFirst({
    where: { id: bookId.data, workspaceId: session.workspace.id, deletedAt: null },
    select: { id: true, title: true },
  });

  if (!book) {
    return errorState("El libro no existe en este espacio de trabajo.");
  }

  let base, mine;
  try {
    base = designSchema.parse(JSON.parse(formValue(formData, "designBase")));
    mine = designSchema.parse({
      style: formValue(formData, "templateId"),
      size: formValue(formData, "trim"),
      chapter: formValue(formData, "chapterStyle"),
      scene: formValue(formData, "sceneMark"),
      ornament: formValue(formData, "ornament"),
      control: formValue(formData, "control") || "editorial",
      reading: formValue(formData, "reading") || "template",
      omitRepeatedChapters: formValue(formData, "omitRepeatedChapters") === "yes",
      balanced: formValue(formData, "balance") === "yes",
      overrides: JSON.parse(formValue(formData, "chapterOverrides") || "{}"),
    });
  } catch {
    return errorState(
      "Revisa la plantilla o vuelve a abrir Maquetación para actualizar el formulario.",
    );
  }
  let result;
  try {
    result = await withSerializableRetry(() =>
      prisma.$transaction(
        async (tx) => {
          const existing = await getBookEdition(session, book.id, tx);
          const current = editionDesign(existing, base.style);
          const { design, conflicts } = mergeDesign(base, mine, current);
          if (conflicts.length) return { conflict: true as const };
          if (!designSchema.safeParse(design).success) return null;
          const template = await getTemplate(session, design.style, tx);
          if (!template) return null;
          const size = design.size;
          if (size.includes("~") && template.slug !== "novela-auvernia") return null;
          const selected = uuidSchema.safeParse(size);
          const page = trimPage(template.page, size);
          const saved = selected.success
            ? await tx.layoutProfile.findFirst({
                where: { id: selected.data, workspaceId: session.workspace.id, deletedAt: null },
              })
            : null;
          const geometry = saved
            ? {
                pageWidthMm: Number(saved.pageWidthMm),
                pageHeightMm: Number(saved.pageHeightMm),
                marginTopMm: Number(saved.marginTopMm),
                marginBottomMm: Number(saved.marginBottomMm),
                marginInnerMm: Number(saved.marginInnerMm),
                marginOuterMm: Number(saved.marginOuterMm),
                gutterMm: Number(saved.gutterMm),
                bleedMm: Number(saved.bleedMm),
                headerDistanceMm: Number(saved.headerDistanceMm),
                footerDistanceMm: Number(saved.footerDistanceMm),
              }
            : page;
          if (
            !geometry ||
            validateLayoutGeometry(geometry).issues.some((issue) => issue.severity === "error")
          )
            return null;
          const copy = saved && formValue(formData, "copyProfile") === "yes";
          const target =
            copy && saved
              ? await tx.layoutProfile.create({
                  data: {
                    workspaceId: session.workspace.id,
                    name: `Copia · ${saved.name.slice(0, 110)} · ${crypto.randomUUID().slice(0, 8)}`,
                    ...geometry,
                    format: saved.format,
                    mirrorMargins: saved.mirrorMargins,
                    showPageNumbers: saved.showPageNumbers,
                    chapterStartsRecto: saved.chapterStartsRecto,
                    typographyConfig: template.config.typography,
                  },
                })
              : (saved ??
                (page &&
                  (await ensureTemplateProfile(
                    tx,
                    session,
                    book,
                    { ...template, page },
                    existing?.id,
                  ))));
          if (!target) return null;
          const old = existing?.settings;
          const data = {
            settings: {
              ...(old && typeof old === "object" && !Array.isArray(old) ? old : {}),
              control: design.control ?? "editorial",
              reading: design.reading ?? "template",
              omitRepeatedChapters: design.omitRepeatedChapters ?? true,
              balanced: design.balanced,
              overrides: design.overrides,
              ornament: design.ornament,
              sceneMark: design.scene,
              chapterStyle: design.chapter,
              trim: selected.success ? null : size,
            },
            layoutProfileId: target.id,
            editorialTemplateId: template.id,
            format: target.format,
          };
          if (existing) await tx.bookEdition.update({ where: { id: existing.id }, data });
          else
            await tx.bookEdition.create({
              data: { ...data, bookId: book.id, name: `Edición de ${book.title}`, isDefault: true },
            });
          return { profile: target, template, conflict: false as const };
        },
        { isolationLevel: "Serializable" },
      ),
    );
    if (result?.conflict) {
      revalidatePath(`/books/${book.id}/layout`);
      return errorState("Hay cambios en otra sesión.", { designBase: "conflict" });
    }
    if (!result)
      return errorState(
        "El perfil no está disponible o sus márgenes no dejan espacio para el texto.",
      );
  } catch (error) {
    logActionError("layout.edition_update_error", context, error);
    return errorState("No se ha podido aplicar la plantilla al libro.");
  }

  const { profile, template } = result;
  await writeAuditLog(
    {
      action: "LAYOUT_EDITION_UPDATED",
      entityType: "BookEdition",
      entityId: book.id,
      workspaceId: session.workspace.id,
      actorId: session.user.id,
      metadata: {
        templateId: template.id,
        templateSlug: template.slug,
        profileId: profile.id,
      },
    },
    context,
  );

  revalidatePath(`/books/${book.id}`);
  revalidatePath(`/books/${book.id}/layout`);
  revalidatePath(`/books/${book.id}/preview`);

  revalidatePath(`/books/${book.id}/export`);
  return successState("Plantilla aplicada al libro.");
}

export async function updateEditionTocAction(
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
  if (!session) redirect("/login");
  try {
    assertCanPerform(session.workspace.role, "layout:manage");
  } catch {
    return errorState("No tienes permisos para gestionar la maquetación.");
  }
  const bookId = uuidSchema.safeParse(formValue(formData, "bookId"));
  const depth = tocDepthSchema.safeParse(formValue(formData, "tocDepth"));
  if (!bookId.success || !depth.success)
    return errorState("La configuración del índice no es válida.");
  const edition = await prisma.bookEdition.findFirst({
    where: { bookId: bookId.data, book: { workspaceId: session.workspace.id, deletedAt: null } },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    select: { id: true },
  });
  if (!edition) return errorState("Aplica primero una plantilla a este libro.");
  const data = {
    tocDepth: depth.data,
    tocIncludeFrontMatter: formValue(formData, "tocIncludeFrontMatter") === "on",
    tocIncludeBackMatter: formValue(formData, "tocIncludeBackMatter") === "on",
  };
  try {
    const result = await prisma.bookEdition.updateMany({
      where: {
        id: edition.id,
        bookId: bookId.data,
        book: { workspaceId: session.workspace.id, deletedAt: null },
      },
      data,
    });
    if (result.count !== 1) return errorState("La edición ya no está disponible.");
  } catch (error) {
    logActionError("layout.toc_update_error", context, error);
    return errorState("No se ha podido guardar la configuración del índice.");
  }
  await writeAuditLog(
    {
      action: "LAYOUT_EDITION_UPDATED",
      entityType: "BookEdition",
      entityId: edition.id,
      workspaceId: session.workspace.id,
      actorId: session.user.id,
      metadata: data,
    },
    context,
  );
  for (const path of ["", "/layout", "/preview", "/export"])
    revalidatePath(`/books/${bookId.data}${path}`);
  return successState("Configuración del índice guardada.");
}

/**
 * Guarda la decoración de página de la edición.
 *
 * No duplica la plantilla: escribe `settings.decoration` y la vista previa y el
 * PDF la aplican sobre la configuración heredada.
 */
export async function updateEditionDecorationAction(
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
    assertCanPerform(session.workspace.role, "layout:manage");
  } catch {
    return errorState("No tienes permisos para gestionar la maquetación.");
  }

  const bookId = uuidSchema.safeParse(formValue(formData, "bookId"));

  if (!bookId.success) {
    return errorState("El libro no es válido.");
  }

  const folioPosition = z
    .enum(["bottomCenter", "bottomOuter", "topOuter"])
    .safeParse(formValue(formData, "folioPosition"));
  const pageNumbering = z
    .enum(["arabic", "roman-lower", "roman-upper"])
    .safeParse(formValue(formData, "pageNumbering"));
  const boxes: Record<string, string> = {};

  for (const [position, field] of [
    ["top-left-corner", "boxTopLeftCorner"],
    ["top-left", "boxTopLeft"],
    ["top-center", "boxTopCenter"],
    ["top-right", "boxTopRight"],
    ["top-right-corner", "boxTopRightCorner"],
    ["bottom-left-corner", "boxBottomLeftCorner"],
    ["bottom-left", "boxBottomLeft"],
    ["bottom-center", "boxBottomCenter"],
    ["bottom-right", "boxBottomRight"],
    ["bottom-right-corner", "boxBottomRightCorner"],
  ] as const) {
    const value = formValue(formData, field).trim();

    if (value) {
      boxes[position] = value;
    }
  }

  const parseJson = (name: string): unknown => {
    const raw = formValue(formData, name).trim();

    if (!raw) {
      return {};
    }

    try {
      return JSON.parse(raw) as unknown;
    } catch {
      return null;
    }
  };
  const pageMasters = parseJson("pageMasters");
  const sectionMasters = parseJson("sectionMasters");

  if (pageMasters === null || sectionMasters === null) {
    return errorState("Las páginas maestras no son válidas.");
  }

  const parsed = editionDecorationSchema.safeParse({
    ...(folioPosition.success ? { folioPosition: folioPosition.data } : {}),
    ...(pageNumbering.success ? { pageNumbering: pageNumbering.data } : {}),
    ...(Object.keys(boxes).length > 0 ? { marginBoxes: boxes } : {}),
    pageMasters,
    sectionMasters,
  });

  if (!parsed.success) {
    return errorState("La decoración de página no es válida.");
  }

  const edition = await prisma.bookEdition.findFirst({
    where: {
      bookId: bookId.data,
      book: { workspaceId: session.workspace.id, deletedAt: null },
    },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    select: { id: true, settings: true },
  });

  if (!edition) {
    return errorState("La edición no existe en este espacio de trabajo.");
  }

  const settings =
    edition.settings && typeof edition.settings === "object"
      ? (edition.settings as Record<string, unknown>)
      : {};

  await prisma.bookEdition.update({
    where: { id: edition.id },
    data: { settings: { ...settings, decoration: parsed.data } },
  });

  for (const path of ["/layout", "/preview", "/export"])
    revalidatePath(`/books/${bookId.data}${path}`);

  return successState("Decoración de página guardada.");
}
