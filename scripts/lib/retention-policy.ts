import type { Prisma } from "../../packages/database/src/index";

export const SESSION_RETENTION_DAYS = 30;

export function sessionRetentionWhere(now: Date): Prisma.SessionWhereInput {
  const cutoff = new Date(now.getTime() - SESSION_RETENTION_DAYS * 86_400_000);
  return { OR: [{ expiresAt: { lt: cutoff } }, { revokedAt: { lt: cutoff } }] };
}

export const INVITATION_RETENTION_DAYS = 30;

export function invitationRetentionWhere(now: Date): Prisma.WorkspaceInvitationWhereInput {
  const cutoff = new Date(now.getTime() - INVITATION_RETENTION_DAYS * 86_400_000);
  // La caducidad original no debe acortar el plazo de una resolución reciente.
  return {
    updatedAt: { lt: cutoff },
    OR: [
      { expiresAt: { lt: cutoff } },
      { revokedAt: { lt: cutoff } },
      { acceptedAt: { lt: cutoff } },
    ],
  };
}

export class RetentionArgumentError extends Error {}

/** No convertir errores de escritura de opciones en una ejecución destructiva. */
export function retentionDryRun(args: string[]): boolean {
  if (args.some((arg) => arg !== "--dry-run") || args.length > 1) {
    throw new RetentionArgumentError("Uso: retention:clean [--dry-run]");
  }
  return args.length === 1;
}
