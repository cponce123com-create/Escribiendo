"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { requireSession } from "@/lib/auth/session";
import { assertServerActionOrigin } from "@/lib/security/request-context";
import { isProduction } from "@/lib/env";
import { ADVANCED_MODE_COOKIE } from "./cookie";

const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

export async function setAdvancedModeAction(formData: FormData): Promise<void> {
  await assertServerActionOrigin();
  await requireSession();

  const store = await cookies();

  if (formData.get("advanced") === "1") {
    store.set(ADVANCED_MODE_COOKIE, "1", {
      httpOnly: true,
      maxAge: ONE_YEAR_SECONDS,
      path: "/",
      sameSite: "lax",
      secure: isProduction(),
    });
  } else {
    store.delete(ADVANCED_MODE_COOKIE);
  }

  revalidatePath("/", "layout");
}
