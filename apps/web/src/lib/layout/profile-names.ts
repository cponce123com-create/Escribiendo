/**
 * Nombres de los perfiles que crea la aplicación al aplicar una plantilla.
 *
 * Sirven a un solo libro (o vienen de versiones anteriores) y repiten el estilo
 * ya elegido, así que no se ofrecen junto a los que el autor creó a propósito.
 * Un perfil renombrado deja de coincidir y cuenta como propio.
 */
const AUTOMATIC = [/^(?:Maqueta|Copia) · .* · [0-9a-f]{8}$/u, /^Plantilla: /u];

export function isAutomaticProfile(name: string): boolean {
  return AUTOMATIC.some((pattern) => pattern.test(name));
}

/** Nombre sin los prefijos ni los códigos internos, también en copias de copias. */
export function profileLabel(name: string): string {
  const label = name
    .replace(/^(?:Maqueta|Copia) · (.*) · [0-9a-f]{8}$/u, "$1")
    .replace(/^Plantilla: /u, "");

  return label === name ? name : profileLabel(label);
}

/** Separa los perfiles que se ofrecen de los que quedan plegados. */
export function groupProfiles<T extends { id: string; name: string }>(
  profiles: readonly T[],
  keep: readonly (string | null | undefined)[],
): { shown: T[]; automatic: T[] } {
  const shown: T[] = [];
  const automatic: T[] = [];

  for (const profile of profiles)
    (isAutomaticProfile(profile.name) && !keep.includes(profile.id) ? automatic : shown).push(
      profile,
    );

  return { shown, automatic };
}
