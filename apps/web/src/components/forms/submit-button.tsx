"use client";

import { useFormStatus } from "react-dom";

interface SubmitButtonProps {
  label: string;
  pendingLabel: string;
  className?: string;
  disabled?: boolean;
  /** Campo que identifica el botón pulsado cuando el formulario tiene varios. */
  name?: string;
  value?: string;
}

export function SubmitButton({
  label,
  pendingLabel,
  className = "btn btn-primary",
  disabled = false,
  name,
  value,
}: SubmitButtonProps) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      name={name}
      value={value}
      className={className}
      disabled={disabled || pending}
      aria-disabled={disabled || pending}
    >
      {pending ? (
        <>
          <span className="spinner" aria-hidden="true" />
          <span>{pendingLabel}</span>
        </>
      ) : (
        label
      )}
    </button>
  );
}
