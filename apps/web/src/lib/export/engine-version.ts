/**
 * Versión del motor de composición y exportación.
 *
 * Forma parte de la huella de cada exportación. Súbela siempre que un cambio
 * de código altere el archivo resultante (interlineado, saltos, márgenes,
 * fuentes…): así, al volver a pedir un libro se genera de nuevo en lugar de
 * devolver un trabajo hecho con el motor anterior, que ya no se puede
 * reproducir.
 */
export const EXPORT_ENGINE_VERSION = 9;
