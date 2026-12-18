import type { Node as Doc } from "@tiptap/pm/model";

export type Change = { oldStart: number; oldEnd: number; start: number; end: number };
function blocks(doc: Doc) {
  const nodes: Doc[] = [],
    pos: number[] = [];
  doc.forEach((node, offset) => {
    nodes.push(node);
    pos.push(offset);
  });
  pos.push(doc.content.size);
  return { nodes, pos };
}
// Un prefijo y un sufijo comunes suelen dejar solo el párrafo editado.
// Acotamos la matriz para evitar picos de memoria en importaciones largas.
export function changes(before: Doc, now: Doc): Change[] {
  const a = blocks(before),
    b = blocks(now);
  let first = 0,
    m = a.nodes.length,
    n = b.nodes.length;
  while (first < Math.min(m, n) && a.nodes[first]!.eq(b.nodes[first]!)) first++;
  while (m > first && n > first && a.nodes[m - 1]!.eq(b.nodes[n - 1]!)) {
    m--;
    n--;
  }
  const result: Change[] = [];
  function push(i: number, j: number, k: number, l: number) {
    if (i !== j || k !== l)
      result.push({ oldStart: a.pos[i]!, oldEnd: a.pos[j]!, start: b.pos[k]!, end: b.pos[l]! });
  }
  if (m === first || n === first || (m - first) * (n - first) > 200000) {
    push(first, m, first, n);
    return result;
  }
  const stride = n - first + 1;
  const matrix = new Uint32Array((m - first + 1) * stride);
  for (let i = m - 1; i >= first; i--)
    for (let j = n - 1; j >= first; j--) {
      const p = (i - first) * stride + j - first;
      matrix[p] = a.nodes[i]!.eq(b.nodes[j]!)
        ? 1 + matrix[p + stride + 1]!
        : Math.max(matrix[p + stride]!, matrix[p + 1]!);
    }
  let i = first,
    j = first;
  while (i < m && j < n) {
    const p = (i - first) * stride + j - first;
    if (a.nodes[i]!.eq(b.nodes[j]!)) {
      i++;
      j++;
      continue;
    }
    // Emparejar párrafos sustituidos; conservar las inserciones como bloques separados.
    if (matrix[p + stride] === matrix[p + 1]) {
      push(i, i + 1, j, j + 1);
      i++;
      j++;
    } else if (matrix[p + stride]! > matrix[p + 1]!) {
      push(i, i + 1, j, j);
      i++;
    } else {
      push(i, i, j, j + 1);
      j++;
    }
  }
  push(i, m, j, n);
  return result;
}
export function locate(doc: Doc, text: string) {
  if (!text || text.length > 1000) return null;
  let found: { from: number; to: number } | null = null,
    ambiguous = false;
  doc.descendants((node, pos) => {
    if (ambiguous) return false;
    if (!node.isTextblock) return true;
    const line = node.textBetween(0, node.content.size, "", "\uFFFC");
    const i = line.indexOf(text);
    if (i >= 0) {
      if (found || line.indexOf(text, i + 1) >= 0) ambiguous = true;
      found = { from: pos + 1 + i, to: pos + 1 + i + text.length };
    }
    return false;
  });
  return ambiguous ? null : found;
}
export function chunks(text: string) {
  return text
    .split(/(?<=[.!?…])\s+|\n+/u)
    .flatMap((s) => s.match(/[\s\S]{1,240}/gu) ?? [])
    .filter((s) => s.trim());
}
