import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthHeading } from "@/components/auth/auth-heading";
import { RegisterForm } from "@/components/auth/auth-forms";
import { getSession } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Registrarse" };

export default async function RegisterPage() {
  if (await getSession()) redirect("/dashboard");

  return (
    <>
      <AuthHeading
        eyebrow="Registro"
        title="Crea tu estudio"
        description="Tendrás un espacio privado para tus libros. Tú decides con quién compartirlos."
      />
      <RegisterForm />
      <p className="mt-6 text-center text-sm text-ink-soft">
        ¿Ya tienes una cuenta?{" "}
        <Link href="/login" className="font-semibold text-accent underline">
          Acceder
        </Link>
      </p>
    </>
  );
}
