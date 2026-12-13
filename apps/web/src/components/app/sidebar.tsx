import { StudioRail } from "@/components/books/studio-rail";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { NavLinks } from "@/components/app/nav-links";
import { ToolLinks } from "@/components/app/tool-links";

import { BookIcon, LogOutIcon } from "@/components/icons";
import { logoutAction } from "@/lib/auth/actions";
import type { SessionContext } from "@/lib/auth/session";

interface SidebarProps {
  session: SessionContext;
}

export function Sidebar({ session }: SidebarProps) {
  return (
    <aside
      id="navegacion-principal"
      className="app-sidebar hidden min-h-svh flex-col border-r lg:flex"
      aria-label="Barra lateral principal"
    >
      <StudioRail />
      <div className="standard-sidebar-content contents">
        <div className="px-5 pb-5 pt-6">
          <Logo href="/dashboard" />
          <p className="mt-3 truncate text-xs text-ink-muted">{session.workspace.name}</p>
        </div>

        <div className="px-4 pb-4">
          <NavLinks />
        </div>
        <div className="sidebar-tools mx-4 border-t border-line py-3">
          <p className="meta-label mb-3">Herramientas</p>
          <ToolLinks />
        </div>
        <div className="mx-4 border-t border-line py-3">
          <Link href="/guide" className="nav-item">
            <BookIcon />
            <span>Guía y recursos</span>
          </Link>
        </div>

        <div className="mt-auto border-t border-line p-4">
          <form action={logoutAction}>
            <button type="submit" className="btn btn-ghost btn-sm w-full justify-start">
              <LogOutIcon className="size-4" />
              Cerrar sesión
            </button>
          </form>
        </div>
      </div>
    </aside>
  );
}
