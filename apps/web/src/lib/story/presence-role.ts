export type PresenceRole = "PROTAGONIST" | "MAIN" | "SECONDARY" | "INCIDENTAL";

/**
 * Papel según la presencia. El reparto se mide contra el personaje más nombrado
 * del propio libro, porque veinte menciones son muchas en un cuento y pocas en
 * una novela.
 */
export function presenceRole(input: {
  mentions: number;
  sections: number;
  totalSections: number;
  topMentions: number;
  /** Puesto por menciones, empezando en cero. */
  rank: number;
}): PresenceRole | null {
  const { mentions, sections, rank } = input;
  if (!mentions) return null;
  const weight = mentions / Math.max(1, input.topMentions),
    coverage = sections / Math.max(1, input.totalSections);
  if (mentions >= 10 && rank < 3 && weight >= 0.5 && coverage >= 0.4) return "PROTAGONIST";
  if (mentions >= 10 && weight >= 0.12 && (coverage >= 0.3 || (weight >= 0.3 && sections >= 2)))
    return "MAIN";
  if (mentions >= 8 || (mentions >= 4 && sections >= 2) || (sections >= 3 && mentions >= 3))
    return "SECONDARY";
  return "INCIDENTAL";
}
