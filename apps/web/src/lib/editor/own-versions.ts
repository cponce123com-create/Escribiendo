/**
 * Versiones de cada sección que ha guardado esta pestaña.
 *
 * Cuando la página recibe una versión nueva hay dos casos muy distintos:
 *
 * - La guardó esta misma pestaña. El editor ya tiene ese texto, y quizá más:
 *   volver a montarlo borraría de la pantalla lo escrito mientras tanto, el
 *   cursor y el historial de deshacer.
 * - Viene de fuera (una revisión restaurada, un reemplazo en todo el libro,
 *   otra pestaña). Entonces sí hay que cargar el contenido nuevo.
 *
 * El aviso del servidor puede llegar antes que la respuesta del guardado, así
 * que se apunta la versión esperada antes de enviar la petición.
 */
const own = new Map<string, Set<number>>();

/** Anota la versión que producirá el guardado que se va a enviar. */
export function expectOwnVersion(sectionId: string, version: number): void {
  const versions = own.get(sectionId) ?? new Set<number>();
  versions.add(version);
  own.set(sectionId, versions);
}

/** El guardado no se confirmó: esa versión, si aparece, será de otro. */
export function forgetOwnVersion(sectionId: string, version: number): void {
  own.get(sectionId)?.delete(version);
}

export function isOwnVersion(sectionId: string, version: number): boolean {
  return own.get(sectionId)?.has(version) ?? false;
}
