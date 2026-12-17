import "server-only";

/** Tiempo seguido de cálculo antes de atender a los demás. */
const SLICE_MS = 12;
const state = globalThis as typeof globalThis & { __escribiendoComposition?: Promise<void> };

/**
 * Recorre un cálculo largo sin acaparar el proceso.
 *
 * El servidor es un solo hilo: componer un libro de una vez dejaba a todo el
 * mundo sin guardar ni navegar. Cada pocos milisegundos se cede el turno. Las
 * composiciones hacen cola entre sí, porque dos libros a la vez no caben en la
 * memoria del plan gratuito.
 */
export async function runCooperatively<T>(steps: () => Generator<void, T, void>): Promise<T> {
  const previous = state.__escribiendoComposition ?? Promise.resolve();
  let release: () => void = () => undefined;
  state.__escribiendoComposition = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previous;

  try {
    const running = steps();
    let until = performance.now() + SLICE_MS;
    let step = running.next();

    while (!step.done) {
      if (performance.now() >= until) {
        await new Promise<void>((resolve) => setImmediate(resolve));
        until = performance.now() + SLICE_MS;
      }
      step = running.next();
    }

    return step.value;
  } finally {
    release();
  }
}
