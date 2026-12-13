import { StudioSearch, StudioNotifications } from "@/components/books/studio-topbar";
import Link from "next/link";
import { LibrarySearch } from "@/components/app/library-search";
import { WorkspaceSwitcher } from "@/components/app/workspace-switcher";
import { NavLinks } from "@/components/app/nav-links";
import { ToolLinks } from "@/components/app/tool-links";
import { Logo } from "@/components/brand/logo";
import { AppSidebarToggle } from "@/components/app/app-shell";
import { MobileNavigation } from "./mobile-navigation";
import { BookIcon, LogOutIcon } from "@/components/icons";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { logoutAction } from "@/lib/auth/actions";
import type { SessionContext } from "@/lib/auth/session";
import { getInitials } from "@/lib/ui/format";

interface AppTopbarProps {
  session: SessionContext;
}

export function AppTopbar({ session }: AppTopbarProps) {
  return (
    <header className="app-topbar sticky top-0 z-30 border-b border-line">
      <div className="studio-topbar-inner flex items-center gap-4 px-4 py-3 sm:px-6 lg:px-8">
        <Link href="/books" className="studio-brand">
          <strong>ESCRIBIENDO</strong>
          <span>EDITORIAL NO PARA TODOS</span>
        </Link>
        <AppSidebarToggle />
        <MobileNavigation>
          <NavLinks />
          <p className="meta-label mt-4 mb-2 border-t pt-4">Herramientas</p>
          <ToolLinks />
          <Link href="/guide" className="nav-item">
            <BookIcon />
            Guía y recursos
          </Link>
          {session.workspaces.length > 1 && (
            <WorkspaceSwitcher mobile activo={session.workspace} estudios={session.workspaces} />
          )}
          <form action={logoutAction} className="border-t mt-4 pt-3">
            <button type="submit" className="nav-item w-full">
              <LogOutIcon />
              Cerrar sesión
            </button>
          </form>
        </MobileNavigation>
        <div className="studio-search-slot">
          <StudioSearch />
        </div>
        <div className="lg:hidden">
          <Logo href="/dashboard" />
        </div>

        <div className="standard-workspace-label hidden min-w-0 lg:block">
          {session.workspaces.length > 1 && (
            <details className="workspace-menu">
              <summary>Cambiar de estudio</summary>
              <div className="panel p-4">
                <WorkspaceSwitcher activo={session.workspace} estudios={session.workspaces} />
              </div>
            </details>
          )}
        </div>

        <div className="standard-search-slot">
          <LibrarySearch />
        </div>
        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          <div className="studio-notification-slot">
            <StudioNotifications />
          </div>
          <Link
            href="/account"
            className="flex items-center gap-2.5 rounded-full border border-line bg-surface/70 py-1 pl-1 pr-3 transition-colors hover:border-line-strong hover:bg-surface"
            aria-label="Abrir mi cuenta"
          >
            <span className="avatar" aria-hidden="true">
              {getInitials(session.user.name)}
            </span>
            <span className="hidden max-w-36 truncate text-xs font-medium text-ink-soft sm:block">
              {session.user.name}
            </span>
          </Link>
        </div>
      </div>
    </header>
  );
}
