"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useStudioMode } from "@/components/app/studio-mode";
import {
  BookIcon,
  ChartIcon,
  DashboardIcon,
  LibraryIcon,
  NoteIcon,
  UserIcon,
  UsersIcon,
} from "@/components/icons";

export function GuideLink() {
  const pathname = usePathname();
  return (
    <Link
      href="/guide"
      className="nav-item"
      aria-current={pathname === "/guide" ? "page" : undefined}
    >
      <BookIcon />
      <span>Guía y recursos</span>
    </Link>
  );
}

const NAV_ITEMS = [
  { href: "/dashboard", label: "Panel", icon: DashboardIcon },
  { href: "/books", label: "Biblioteca", icon: LibraryIcon },
  { href: "/notes", label: "Notas", icon: NoteIcon },
  { href: "/stats", label: "Estadísticas", icon: ChartIcon },
  { href: "/team", label: "Equipo", icon: UsersIcon },
  { href: "/account", label: "Mi cuenta", icon: UserIcon },
] as const;

export function NavLinks() {
  const pathname = usePathname();
  const { team } = useStudioMode();

  return (
    <nav aria-label="Navegación principal" className="space-y-1">
      {NAV_ITEMS.filter((item) => team || item.href !== "/team").map((item) => {
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        const Icon = item.icon;

        return (
          <Link
            key={item.href}
            href={item.href}
            className="nav-item"
            aria-current={active ? "page" : undefined}
          >
            <Icon />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
