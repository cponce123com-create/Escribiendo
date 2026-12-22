import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import type { SessionContext } from "@/lib/auth/session";
import { prisma } from "@/lib/db";

/**
 * Modo del estudio.
 *
 * Por defecto solo se enseña lo que hace falta para escribir, corregir y
 * publicar. El modo avanzado añade las herramientas de análisis. Es una
 * preferencia de pantalla de este navegador: no da ni quita permisos, y las
 * páginas avanzadas siguen abriéndose por su dirección.
 */
export const ADVANCED_MODE_COOKIE = "escribiendo-modo-avanzado";

export interface StudioMode {
  advanced: boolean;
  /** Hay más personas en el estudio, o se han pedido todas las herramientas. */
  team: boolean;
}

export async function isAdvancedMode(): Promise<boolean> {
  return (await cookies()).get(ADVANCED_MODE_COOKIE)?.value === "1";
}

const countMembers = cache((workspaceId: string) =>
  prisma.workspaceMember.count({ where: { workspaceId } }),
);

export async function getStudioMode(session: SessionContext): Promise<StudioMode> {
  const advanced = await isAdvancedMode();

  return { advanced, team: advanced || (await countMembers(session.workspace.id)) > 1 };
}
