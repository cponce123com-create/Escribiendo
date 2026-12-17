"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { Capacitor } from "@capacitor/core";
import { StudioIcon } from "@/components/books/studio-icon";

const subscribe = () => () => undefined;
const isAndroid = () => Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";

/**
 * Acceso al lector con voz.
 *
 * La voz la pone la aplicación Android. En el navegador el enlace llevaba a una
 * pantalla que solo decía «disponible en Android», así que ahí no se ofrece.
 */
export function ReaderLink({ href }: { href: string }) {
  const android = useSyncExternalStore(subscribe, isAndroid, () => false);
  if (!android) return null;

  return (
    <Link className="studio-reader-link" title="Lectura en voz alta" href={href}>
      <StudioIcon name="book" />
      Abrir lector
    </Link>
  );
}
