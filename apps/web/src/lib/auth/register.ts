"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  emailSchema,
  firstZodError,
  passwordSchema,
  personNameSchema,
  zodFieldErrors,
} from "@escribiendo/shared";
import { logActionError } from "@/lib/action-logging";
import { prisma } from "@/lib/db";
import { errorState, formValue } from "@/lib/form-helpers";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { assertServerActionOrigin, type RequestContext } from "@/lib/security/request-context";
import type { AuthActionState } from "./action-state";
import { writeAuditLog } from "./audit";
import { passwordContainsIdentity, passwordsMatch, slugifyWorkspaceName } from "./identity";
import { hashPassword } from "./password";
import { createSession, getSession } from "./session";

const registration = z.object({
  name: personNameSchema,
  email: emailSchema,
  password: passwordSchema,
  confirmPassword: z.string().max(128),
});

export async function registerAction(
  _state: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  let context: RequestContext | undefined;
  let created = false;
  try {
    context = await assertServerActionOrigin();
    if (await getSession()) return errorState("Cierra tu sesión antes de crear otra cuenta.");
    const limit = consumeRateLimit({
      scope: "register",
      identifier: context.ip ?? "unknown",
      limit: 5,
      windowMs: 15 * 60_000,
    });
    if (!limit.allowed) {
      return errorState("Demasiados intentos de registro. Vuelve a intentarlo en 15 minutos.");
    }

    const parsed = registration.safeParse({
      name: formValue(formData, "name"),
      email: formValue(formData, "email"),
      password: formValue(formData, "password"),
      confirmPassword: formValue(formData, "confirmPassword"),
    });
    if (!parsed.success)
      return errorState(firstZodError(parsed.error), zodFieldErrors(parsed.error));
    const { name, email, password, confirmPassword } = parsed.data;
    if (!passwordsMatch(password, confirmPassword)) {
      return errorState("Las contraseñas no coinciden.", {
        confirmPassword: "Repite la misma contraseña.",
      });
    }
    if (passwordContainsIdentity(password, email, name)) {
      return errorState("Elige otra contraseña.", {
        password: "No uses tu nombre ni tu correo electrónico.",
      });
    }

    // La primera cuenta siempre debe pasar por /setup y su token de instalación.
    const installed = await prisma.user.findFirst({
      where: { role: "SUPERADMIN", isActive: true, deletedAt: null },
      select: { id: true },
    });
    if (!installed) return errorState("El registro todavía no está disponible.");

    const passwordHash = await hashPassword(password);
    const { userId, workspaceId } = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { name, email, passwordHash, role: "AUTHOR" },
        select: { id: true },
      });
      const workspace = await tx.workspace.create({
        data: {
          name: `Estudio de ${name}`,
          slug: `${slugifyWorkspaceName(name)}-${randomUUID()}`,
          ownerId: user.id,
          members: { create: { userId: user.id, role: "OWNER" } },
        },
        select: { id: true },
      });
      return { userId: user.id, workspaceId: workspace.id };
    });
    created = true;
    await writeAuditLog(
      {
        action: "AUTH_REGISTERED",
        entityType: "Workspace",
        entityId: workspaceId,
        workspaceId,
        actorId: userId,
      },
      context,
    );
    await createSession(userId, context, workspaceId);
  } catch (error) {
    if (created) return errorState("Tu estudio ya está creado. Accede con tu correo y contraseña.");
    if (error instanceof Error && "code" in error && error.code === "P2002") {
      return errorState(
        "No pudimos crear la cuenta con esos datos. Si ya tienes una cuenta, accede a tu estudio.",
      );
    }
    logActionError("auth.registration_error", context, error);
    return errorState("No se pudo completar el registro. Vuelve a intentarlo en unos minutos.");
  }

  redirect("/dashboard");
}
