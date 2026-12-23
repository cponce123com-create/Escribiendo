"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { CURRENT_BOOK_COOKIE } from "@/lib/story/current-book-key";

const BOOK_PATH = /^\/books\/([0-9a-f]{8}-[0-9a-f-]{27})(?:\/|$)/iu;

/** Recuerda el libro abierto para que Personajes se abra directamente en él. */
export function RememberBook({ bookId }: { bookId?: string }) {
  const pathname = usePathname();
  const current = bookId ?? BOOK_PATH.exec(pathname)?.[1];

  useEffect(() => {
    if (!current) return;
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${CURRENT_BOOK_COOKIE}=${current}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
  }, [current]);

  return null;
}
