"use client";
import type { Editor } from "@tiptap/core";
import type { sectionReview } from "@/lib/editor/section-review";
import { useEffect, useRef, useState } from "react";

export function ContinuityPanel({
  editor,
  sectionId,
  title,
}: {
  editor: Editor;
  sectionId: string;
  title: string;
}) {
  const [result, setResult] = useState<ReturnType<typeof sectionReview> | null>(null);
  const [status, setStatus] = useState("");
  const worker = useRef<Worker | null>(null);
  useEffect(() => {
    const clear = () => {
      worker.current?.terminate();
      worker.current = null;
      setResult(null);
      setStatus("");
    };
    editor.on("update", clear);
    return () => {
      worker.current?.terminate();
      editor.off("update", clear);
    };
  }, [editor]);
  const review = () => {
    if (worker.current) {
      worker.current.terminate();
      worker.current = null;
      setStatus("");
      return;
    }
    setStatus("Analizando la sección…");
    setResult(null);
    const fail = () => {
      worker.current?.terminate();
      worker.current = null;
      setStatus("No se pudo analizar la sección. Vuelve a intentarlo.");
    };
    try {
      const task = new Worker(new URL("./continuity.worker.ts", import.meta.url));
      worker.current = task;
      task.onerror = fail;
      task.onmessage = (event: MessageEvent<ReturnType<typeof sectionReview>>) => {
        if (worker.current !== task) return;
        task.terminate();
        worker.current = null;
        setResult(event.data);
        setStatus(
          event.data.total
            ? `Posibles inconsistencias · ${event.data.alerts.length} de ${event.data.total}`
            : "Sin alertas de continuidad en esta sección.",
        );
      };
      task.postMessage({
        id: sectionId,
        title,
        order: 1,
        content: editor.getText({ blockSeparator: "\n\n" }),
      });
    } catch {
      fail();
    }
  };
  return (
    <div className="my-2 text-sm">
      <button type="button" className="secondary-button" onClick={review}>
        {status.startsWith("Analizando") ? "Cancelar análisis" : "Revisar continuidad"}
      </button>
      <span role="status" className="ml-2">
        {status}
      </span>
      {result && (
        <>
          {result.warnings.map((w) => (
            <p key={w}>{w}</p>
          ))}
          {(["names", "dates", "repeats"] as const).map((k) =>
            result[k].length ? (
              <details key={k}>
                <summary>
                  {
                    {
                      names: "Posibles personajes y menciones",
                      dates: "Referencias temporales en orden de lectura",
                      repeats: "Párrafos repetidos",
                    }[k]
                  }{" "}
                  · {result[k].length} visibles
                </summary>
                <ol>
                  {result[k].map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ol>
              </details>
            ) : null,
          )}
        </>
      )}
      {result?.alerts.map((a) => (
        <details key={a.key} className="my-2">
          <summary>
            {a.characterName} · {a.title}
          </summary>
          <p>{a.message}</p>
          {a.excerpts.map((s, i) => (
            <blockquote key={i}>{s}</blockquote>
          ))}
          <p>{a.suggestion}</p>
        </details>
      ))}
    </div>
  );
}
