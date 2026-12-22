import Link from "next/link";
import { IMAGE_PROBLEM_LABELS, type ImageProblem } from "@/lib/editorial/image-problems";

/** Enumera las imágenes que faltan y lleva a la sección donde se arreglan. */
export function ImageProblemsNotice({
  bookId,
  problems,
}: {
  bookId: string;
  problems: readonly ImageProblem[];
}) {
  if (problems.length === 0) return null;

  return (
    <details className="alert alert-error block text-sm" open={problems.length <= 4}>
      <summary className="cursor-pointer font-semibold">
        {problems.length === 1
          ? "Una imagen no saldrá en el libro"
          : `${problems.length} imágenes no saldrán en el libro`}
      </summary>
      <ul className="mt-2 space-y-1">
        {problems.map((problem, index) => (
          <li key={`${problem.sectionId}-${index}`}>
            <Link className="underline" href={`/books/${bookId}/sections/${problem.sectionId}`}>
              {problem.sectionTitle || "Sección sin título"}
            </Link>{" "}
            · «{problem.label}» {IMAGE_PROBLEM_LABELS[problem.reason]}.
          </li>
        ))}
      </ul>
      <p className="mt-2">Abre la sección para subirla a la biblioteca o reemplazarla.</p>
    </details>
  );
}
