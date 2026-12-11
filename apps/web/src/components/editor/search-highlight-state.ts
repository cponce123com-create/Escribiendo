/** Última búsqueda activa en la sección abierta, incluso si se remonta el editor. */
let active: { path: string; query: string } | null = null;

export function rememberSearchHighlight(path: string, query: string): void {
  active = { path, query };
}

export function currentSearchHighlight(path: string): string {
  return active?.path === path ? active.query : "";
}
