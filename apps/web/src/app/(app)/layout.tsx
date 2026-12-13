import type { ReactNode } from "react";
import { AppShell } from "@/components/app/app-shell";
import { Sidebar } from "@/components/app/sidebar";
import { AppTopbar } from "@/components/app/topbar";
import { requireSession } from "@/lib/auth/session";

export default async function AppLayout({ children }: { children: ReactNode }) {
  // Si la base de datos no tiene el esquema que espera el código,
  // `requireSession` lleva a la pantalla de migración pendiente.
  const session = await requireSession();

  return (
    <AppShell sidebar={<Sidebar session={session} />}>
      <div className="flex min-h-svh min-w-0 flex-col">
        <AppTopbar session={session} />

        <main id="contenido" className="flex-1 px-4 py-5 sm:px-6 lg:px-10 lg:py-8">
          {children}
        </main>
      </div>
    </AppShell>
  );
}
