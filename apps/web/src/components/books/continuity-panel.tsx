"use client";
import type { Editor } from "@tiptap/core";
import type { ContinuityAlert } from "@/lib/story/engine/types";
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
  const [alerts, setAlerts] = useState<ContinuityAlert[]>([]);
  const [status, setStatus] = useState("");
  const worker = useRef<Worker | null>(null);
  useEffect(() => {
    const clear = () => {
      worker.current?.terminate();
      worker.current = null;
      setAlerts([]);
      setStatus("");
    };
    editor.on("update", clear);
    return () => {
      worker.current?.terminate();
      editor.off("update", clear);
    };
  }, [editor]);
  const review = () => {
    if (worker.current) return;
    setStatus("Analizando la sección…");
    setAlerts([]);
    const fail = () => {
      worker.current?.terminate();
      worker.current = null;
      setStatus("No se pudo analizar la sección. Vuelve a intentarlo.");
    };
    try {
      const task = new Worker(new URL("./continuity.worker.ts", import.meta.url));
      worker.current = task;
      task.onerror = fail;
      task.onmessage = (event: MessageEvent<ContinuityAlert[]>) => {
        if (worker.current !== task) return;
        task.terminate();
        worker.current = null;
        setAlerts(event.data);
        setStatus(
          event.data.length
            ? "Posibles inconsistencias en esta sección"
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
        Revisar continuidad
      </button>
      <span role="status" className="ml-2">
        {status}
      </span>
      {alerts.map((a) => (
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
