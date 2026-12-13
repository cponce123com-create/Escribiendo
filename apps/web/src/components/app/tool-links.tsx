"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookIcon, LayoutIcon, UsersIcon } from "@/components/icons";

const TOOL_ITEMS = [
  { href: "/planning", label: "Planificación", icon: LayoutIcon },
  { href: "/characters", label: "Personajes", icon: UsersIcon },
  { href: "/narrative", label: "Análisis narrativo", icon: LayoutIcon },
  { href: "/worlds", label: "Mundos", icon: BookIcon },
] as const;

/** Accesos a las herramientas de historia, con estado activo por ruta. */
export function ToolLinks() {
  const pathname = usePathname();

  return (
    <nav aria-label="Herramientas de historia" className="space-y-1">
      {TOOL_ITEMS.map((item) => {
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
