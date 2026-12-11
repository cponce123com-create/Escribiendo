"use client";

import { useTransition, type FormEvent, type ReactNode } from "react";

/** Mantiene los campos si la acción informa de un conflicto de versión. */
export function PreserveEditForm({
  action,
  children,
  className,
}: {
  action: (data: FormData) => void;
  children: ReactNode;
  className?: string;
}) {
  const [pending, startTransition] = useTransition();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => action(data));
  }
  return (
    <form onSubmit={submit} className={className} aria-busy={pending}>
      <fieldset disabled={pending} className="contents">
        {children}
      </fieldset>
    </form>
  );
}
