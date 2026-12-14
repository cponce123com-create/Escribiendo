import { useEffect } from "react";

/** Incluye los enlaces del árbol del manuscrito, que navegan sin recargar el documento. */
export function usePartGuard(active: boolean) {
  useEffect(() => {
    if (!active) return;
    function warn(event: BeforeUnloadEvent) {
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
      if (!window.confirm("Hay cambios sin guardar. ¿Salir y descartarlos?")) {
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
  }, [active]);
}
