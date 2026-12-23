import type { ReactNode } from "react";
import { AppShell } from "@/components/app/app-shell";
import { RememberBook } from "@/components/app/remember-book";
import { Sidebar } from "@/components/app/sidebar";
import { StudioModeProvider } from "@/components/app/studio-mode";
import { AppTopbar } from "@/components/app/topbar";
import { requireSession } from "@/lib/auth/session";
import { getStudioMode } from "@/lib/studio-mode/cookie";

export default async function AppLayout({ children }: { children: ReactNode }) {
  // Si la base de datos no tiene el esquema que espera el código,
  // `requireSession` lleva a la pantalla de migración pendiente.
  const session = await requireSession();
  const mode = await getStudioMode(session);

  return (
    <StudioModeProvider {...mode}>
      <RememberBook />
      <AppShell sidebar={<Sidebar session={session} />}>
        <div className="flex min-h-svh min-w-0 flex-col">
          <AppTopbar session={session} />

          <main id="contenido" className="flex-1 px-4 py-5 sm:px-6 lg:px-10 lg:py-8">
            {children}
          </main>
        </div>
      </AppShell>
    </StudioModeProvider>
  );
}
