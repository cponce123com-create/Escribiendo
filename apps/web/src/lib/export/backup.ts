import "server-only";
import { emptyTiptapDocument } from "@escribiendo/book-schema";
import type { ZipEntry } from "@escribiendo/export-engine";
import { editorialOrder } from "@/lib/books/reading-order";
import type { SessionContext } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { eachImage } from "@/lib/editorial/image-problems";
import { fetchImageBytes } from "./images";
import { generateFile } from "./generate";
import { loadManuscript } from "./manuscript";

/**
 * Copia completa de un libro.
 *
 * Reúne el manuscrito, los datos del estudio sobre ese libro y las imágenes
 * originales. Cada sección va en el mismo formato que el respaldo del editor,
 * de modo que se puede recuperar con «Restaurar respaldo».
 */

const encode = (value: string): Uint8Array => new TextEncoder().encode(value);
const json = (value: unknown): Uint8Array => encode(JSON.stringify(value, null, 2));

/** Nombre de archivo sin tildes ni signos, válido en cualquier sistema. */
export function backupSlug(value: string, fallback: string): string {
  const slug = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/gu, "")
    .replace(/[^a-zA-Z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .toLowerCase()
    .slice(0, 60)
    .replace(/-+$/u, "");

  return slug || fallback;
}

function imageExtension(src: string): string {
  const match = /\.(jpe?g|png|webp|gif|avif)$/iu.exec(new URL(src).pathname);

  return match?.[1]?.toLowerCase() ?? "jpg";
}

/** Datos del libro, comprobando que pertenece al estudio de la sesión. */
export async function loadBackupBook(session: SessionContext, bookId: string) {
  const live = { deletedAt: null };

  return prisma.book.findFirst({
    where: { id: bookId, workspaceId: session.workspace.id, deletedAt: null },
    include: {
      sections: { where: live, orderBy: [{ sortOrder: "asc" }, { title: "asc" }, { id: "asc" }] },
      assets: { where: { asset: live }, include: { asset: true } },
      // Las notas son privadas de cada persona: solo salen las propias.
      notes: { where: { ...live, userId: session.user.id } },
      comments: { where: live },
      storyPlanItems: { where: live },
      storyCharacters: { where: live },
      characterRelations: true,
      characterEvents: true,
      storyWorlds: { where: live },
      writingBriefs: true,
      editorialMetadata: true,
      contributors: true,
      identifiers: true,
      editorialMatters: { where: live },
      glossaryTerms: true,
      editions: { include: { layoutProfile: true, editorialTemplate: true } },
    },
  });
}

export type BackupBook = NonNullable<Awaited<ReturnType<typeof loadBackupBook>>>;

function readme(title: string, date: Date): string {
  return `Copia de «${title}»
Creada el ${date.toISOString().slice(0, 10)} con Escribiendo.

manuscrito.md   El libro completo para leerlo en cualquier editor de texto.
secciones/      Un archivo por capítulo o página, con su formato.
                Para recuperar uno: ábrelo en el editor, menú «Más»,
                «Restaurar respaldo» y elige su archivo .json.
datos/          Notas, personajes, plan, ficha editorial y maqueta.
imagenes/       Las imágenes originales. datos/imagenes.json dice de dónde
                sale cada una y si alguna no se pudo descargar.

Guarda esta copia fuera de tu computadora: un disco externo o tu nube.
`;
}

/** Entradas del ZIP, de una en una para no reunir todas las fotos en memoria. */
export async function* backupEntries(
  session: SessionContext,
  book: BackupBook,
  date: Date,
): AsyncGenerator<ZipEntry> {
  const { sections, assets, ...data } = book;
  const ordered = editorialOrder(sections);

  yield { name: "LEEME.txt", data: encode(readme(book.title, date)) };

  const readable = await generateFile({
    format: "MARKDOWN",
    title: book.title,
    author: book.penName ?? book.authorName,
    sections: await loadManuscript(session, book.id),
    profile: null,
    typography: {},
    createdAt: date,
  });
  yield { name: "manuscrito.md", data: readable.bytes };

  const index: unknown[] = [];
  for (const [position, { content, ...section }] of ordered.entries()) {
    const file = `secciones/${String(position + 1).padStart(3, "0")}-${backupSlug(section.title, "seccion")}.json`;
    const blank = !content || Object.keys(content as object).length === 0;
    index.push({ archivo: file, ...section });
    yield { name: file, data: encode(JSON.stringify(blank ? emptyTiptapDocument : content)) };
  }

  yield { name: "datos/secciones.json", data: json(index) };
  yield { name: "datos/libro.json", data: json(data) };

  const sources = new Set<string>();
  for (const { asset } of assets) sources.add(asset.secureUrl);
  for (const section of ordered)
    eachImage(section.content, ({ src }) => {
      if (typeof src === "string") sources.add(src);
    });

  const images: { archivo: string | null; origen: string }[] = [];
  let position = 0;
  for (const src of sources) {
    // Las incrustadas ya viajan dentro de su sección.
    if (!/^https:/iu.test(src)) continue;
    const bytes = await fetchImageBytes(src);
    if (!bytes) {
      images.push({ archivo: null, origen: src });
      continue;
    }
    position += 1;
    const file = `imagenes/${String(position).padStart(3, "0")}.${imageExtension(src)}`;
    images.push({ archivo: file, origen: src });
    yield { name: file, data: bytes };
  }

  yield { name: "datos/imagenes.json", data: json(images) };
}
