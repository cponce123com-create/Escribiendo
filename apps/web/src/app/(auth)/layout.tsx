import type { ReactNode } from "react";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme/theme-toggle";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-svh lg:grid lg:grid-cols-[1.05fr_1fr]">
      <aside className="auth-panel relative hidden min-h-svh flex-col justify-between p-12 lg:flex xl:p-16">
        <Logo inverse href="/login" className="relative z-10" />
        <div className="relative z-10 max-w-md py-16">
          <p className="auth-quote text-[#f4eadb]">Del primer borrador al libro terminado.</p>
        </div>
        <p className="relative z-10 text-sm text-[#f4eadb]">Escritura · Revisión · Maquetación</p>
      </aside>

      <main className="relative flex min-h-svh flex-col">
        <div className="flex items-center justify-between gap-4 px-6 py-6 sm:px-10">
          <div className="lg:hidden">
            <Logo href="/login" />
          </div>
          <div className="ml-auto">
            <ThemeToggle />
          </div>
        </div>

        <div className="flex flex-1 items-center px-6 pb-10 sm:px-10 lg:px-14">
          <div className="auth-form-wrap">{children}</div>
        </div>

        <footer className="px-6 pb-7 text-center text-[0.68rem] leading-relaxed text-ink-muted sm:px-10">
          Editorial No Para Todos
        </footer>
      </main>
    </div>
  );
}
