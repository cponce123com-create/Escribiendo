import { titleDesign } from "@/lib/editorial/cover-design";
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { z } from "zod";
import { logoFormats, MAX_LOGO_BYTES } from "@/lib/editorial/title-page";

const snapshot = z.object({
  values: z.array(z.string()),
  include: z.boolean(),
  design: titleDesign.optional(),
  draft: z.string().optional(),
  width: z.number().min(10).max(100).optional(),
  logo: z.string().nullable().optional(),
});
type Snapshot = z.infer<typeof snapshot>;
interface Options {
  ownerKey: string;
  bookId: string;
  part: string;
  id: string | null;
  version: number;
  editable: boolean;
  dirty: boolean;
  pending: boolean;
  data: Snapshot;
  restore: (data: Snapshot) => void;
}

// Si el navegador bloquea el almacenamiento, se conserva el borrador durante la navegación interna.
const memory = new Map<string, Snapshot>();

export function readDraftLogo(url: string) {
  const [header, data] = url.split(",");
  const mime = logoFormats.find((type) => header === "data:" + type + ";base64");
  if (!mime || !data || data.length > Math.ceil(MAX_LOGO_BYTES / 3) * 4) throw new Error("LOGO");
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  return new File([bytes], "logotipo", { type: mime });
}

/** Atrás/Adelante en el App Router no pasa por beforeunload. No alteramos el historial. */
export function usePartGuard({
  ownerKey,
  bookId,
  part,
  id,
  version,
  editable,
  dirty,
  pending,
  data,
  restore,
}: Options) {
  const key = ["part", "v1", ownerKey, bookId, part, id ?? "new", version].join(":");
  // Evitar serializar varios megabytes de imagen en cada pulsación.
  const imageKey = key + ":image";
  const storedLogo = useRef<string | null>(null);
  const [warning, setWarning] = useState("");
  const [temporary, setTemporary] = useState(false);
  const discarded = useRef(false);
  const clear = useCallback(() => {
    discarded.current = true;
    setWarning("");
    memory.delete(key);
    storedLogo.current = null;
    try {
      sessionStorage.removeItem(key);
      sessionStorage.removeItem(imageKey);
    } catch {
      /* Solo en memoria. */
    }
  }, [key, imageKey]);
  const recover = useEffectEvent(() => {
    if (!editable || dirty) return;
    try {
      const saved = memory.get(key) ?? JSON.parse(sessionStorage.getItem(key) ?? "null");
      if (!saved) return;
      const copy = snapshot.parse(saved);
      if (copy.logo === "image") {
        copy.logo = sessionStorage.getItem(imageKey) ?? undefined;
        if (!copy.logo) setWarning("Vuelve a seleccionar el logotipo antes de guardar.");
        storedLogo.current = copy.logo ?? null;
      }
      if (copy.values.length !== data.values.length) throw new Error("FIELDS");
      restore(copy);
    } catch {
      setWarning("No se pudo leer la copia local. Revisa los datos antes de editar.");
    }
  });
  useLayoutEffect(() => {
    let mounted = true;
    queueMicrotask(() => {
      if (mounted) recover();
    });
    return () => {
      mounted = false;
    };
  }, [key]);

  const write = useEffectEvent(() => {
    discarded.current = false;
    try {
      const logo = data.logo ?? null;
      if (storedLogo.current !== logo) {
        sessionStorage.removeItem(imageKey);
        storedLogo.current = null;
      }
      sessionStorage.setItem(key, JSON.stringify({ ...data, logo: logo ? "image" : data.logo }));
      if (logo && !storedLogo.current) {
        sessionStorage.setItem(imageKey, logo);
        storedLogo.current = logo;
      }
      memory.delete(key);
      return true;
    } catch {
      memory.set(key, data);
      return false;
    }
  });
  useLayoutEffect(() => {
    if (!editable || !dirty) return;
    const result = write();
    queueMicrotask(() => setTemporary(!result));
  }, [editable, dirty, key, data.values, data.include, data.draft, data.width, data.logo]);

  useEffect(() => {
    if (!dirty && !pending) return;
    function warn(event: BeforeUnloadEvent) {
      if (discarded.current) return;
      event.preventDefault();
      event.returnValue = true;
    }
    function check(event: MouseEvent) {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      if (
        !link ||
        link.target === "_blank" ||
        link.hasAttribute("download") ||
        link.getAttribute("href")?.startsWith("#")
      )
        return;
      if (window.confirm("Hay cambios sin guardar. ¿Salir y descartarlos?")) {
        clear();
      } else {
        event.preventDefault();
        event.stopPropagation();
      }
    }
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", check, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", check, true);
    };
  }, [dirty, pending, clear]);
  return {
    clear,
    warning:
      dirty && temporary
        ? "Copia temporal. Guarda antes de cerrar o recargar esta pestaña."
        : warning,
  };
}
