"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useStudioMode } from "@/components/app/studio-mode";
import { BookIcon, LayoutIcon, UsersIcon } from "@/components/icons";

const TOOL_ITEMS = [
  { href: "/planning", label: "Planificación", icon: LayoutIcon, advanced: false },
  { href: "/characters", label: "Personajes", icon: UsersIcon, advanced: false },
  { href: "/narrative", label: "Análisis narrativo", icon: LayoutIcon, advanced: true },
  { href: "/worlds", label: "Mundos", icon: BookIcon, advanced: true },
] as const;

/** Accesos a las herramientas de historia, con estado activo por ruta. */
export function ToolLinks() {
  const pathname = usePathname();
  const { advanced } = useStudioMode();

  return (
    <nav aria-label="Herramientas de historia" className="space-y-1">
      {TOOL_ITEMS.filter((item) => advanced || !item.advanced).map((item) => {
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
