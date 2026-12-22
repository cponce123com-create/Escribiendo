import type { ReactNode } from "react";
import { withCloudinaryTransformation } from "@/lib/covers/cloudinary-url";
import type { ManuscriptBlock, ManuscriptRun } from "@/lib/export/manuscript";

const ALIGNMENT = {
  left: "text-left",
  right: "text-right",
  center: "text-center",
  justify: "text-justify",
} as const;

function Run({ run }: { run: ManuscriptRun }) {
  if (run.footnote)
    return (
      <sup>
        <a className="underline" href={`#nota-${run.footnote.number}`}>
          {run.footnote.number}
        </a>
      </sup>
    );

  let content: ReactNode = run.text;
  if (run.superscript) content = <sup>{content}</sup>;
  if (run.subscript) content = <sub>{content}</sub>;
  if (run.strike) content = <s>{content}</s>;
  if (run.underline) content = <u>{content}</u>;
  if (run.italic) content = <em>{content}</em>;
  if (run.bold) content = <strong>{content}</strong>;
  return <>{content}</>;
}

function Block({ block }: { block: ManuscriptBlock }) {
  const content = block.runs?.map((run, index) => <Run key={index} run={run} />) ?? block.text;
  const alignment = block.alignment ? ALIGNMENT[block.alignment] : "";

  switch (block.kind) {
    case "pageBreak":
      return null;
    case "rule":
      return (
        <p className="my-8 text-center" aria-label="Cambio de escena">
          {block.text || "⁂"}
        </p>
      );
    case "image":
      return block.image?.src ? (
        <figure className="my-8">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className="mx-auto h-auto max-h-[80vh] max-w-full"
            src={withCloudinaryTransformation(
              block.image.src,
              // Tamaño de pantalla: el original puede pesar varios megas.
              "c_limit,w_1400,f_auto,q_auto",
            )}
            alt={block.image.alt ?? ""}
            width={block.image.widthPx}
            height={block.image.heightPx}
            loading="lazy"
          />
          {block.image.caption ? (
            <figcaption className="mt-2 text-center text-sm text-ink-muted">
              {block.image.caption}
            </figcaption>
          ) : null}
        </figure>
      ) : null;
    case "title":
    case "heading":
      return <h2 className="mb-3 mt-8 font-serif text-2xl text-ink">{content}</h2>;
    case "quote":
      return (
        <blockquote className="my-4 whitespace-pre-line border-l-2 border-line pl-5 italic">
          {content}
        </blockquote>
      );
    default:
      return block.tableRows ? (
        <div className="my-6 overflow-x-auto">
          <table className="w-full text-left text-base">
            <tbody>
              {block.tableRows.map((row, index) => (
                <tr key={index} className="border-b border-line">
                  {row.map((cell, cellIndex) => (
                    <td key={cellIndex} className="p-2 align-top">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className={`my-4 whitespace-pre-line ${alignment}`}>{content}</p>
      );
  }
}

/** Un capítulo para leer en pantalla. React escapa el texto: no se inserta HTML. */
export function SharedChapter({ blocks }: { blocks: readonly ManuscriptBlock[] }) {
  const notes = blocks.flatMap((block) =>
    (block.runs ?? []).flatMap((run) => (run.footnote ? [run.footnote] : [])),
  );

  return (
    <>
      <div className="font-serif text-lg leading-relaxed text-ink">
        {blocks.map((block, index) => (
          <Block key={index} block={block} />
        ))}
      </div>
      {notes.length > 0 && (
        <aside className="mt-10 border-t border-line pt-4 text-sm text-ink-soft" aria-label="Notas">
          <ol className="space-y-2">
            {notes.map((note) => (
              <li key={note.number} id={`nota-${note.number}`}>
                {note.number}. {note.note}
              </li>
            ))}
          </ol>
        </aside>
      )}
    </>
  );
}
