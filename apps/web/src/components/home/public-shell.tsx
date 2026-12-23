import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/brand/logo";
import { ArrowRightIcon } from "@/components/icons";
import styles from "./home.module.css";

export function StartLink({ children = "Crear mi estudio" }: { children?: string }) {
  return (
    <Link href="/registro" className={styles.action}>
      {children} <ArrowRightIcon width={20} height={20} />
    </Link>
  );
}

/** Cabecera y pie de las páginas que se ven sin cuenta. */
export function PublicShell({
  children,
  signedIn = false,
}: {
  children: ReactNode;
  signedIn?: boolean;
}) {
  return (
    <div className={styles.page} id="arriba">
      <a className="skip-link" href="#inicio">
        Saltar al contenido
      </a>
      <header className={styles.header}>
        <Link href="/" aria-label="Escribiendo, ir al inicio">
          <Logo className={styles.logo} />
        </Link>
        <nav aria-label="Conoce Escribiendo" className={styles.menu}>
          <Link href="/#recorrido">Recorrido</Link>
          <Link href="/#herramientas">Herramientas</Link>
          <Link href="/guia/publicar">Publicar e ISBN</Link>
          <Link href="/#preguntas">Preguntas</Link>
        </nav>
        <div className={styles.actions}>
          {signedIn ? (
            <Link href="/dashboard" className={styles.action}>
              Ir a mi estudio
            </Link>
          ) : (
            <>
              <Link href="/login">Acceder</Link>
              <Link href="/registro" className={styles.action}>
                Registrarse
              </Link>
            </>
          )}
        </div>
      </header>
      <main id="inicio">{children}</main>
      <footer className={styles.footer}>
        <Logo className={styles.logo} />
        <Link href="/guia/publicar">Cómo publicar tu libro</Link>
        <a href="#arriba">Volver arriba ↑</a>
      </footer>
    </div>
  );
}
