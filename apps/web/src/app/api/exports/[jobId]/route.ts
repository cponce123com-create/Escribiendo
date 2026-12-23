import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { canPerform } from "@/lib/books/permissions";
import { prisma } from "@/lib/db";
import { downloadExpiry, signDownload } from "@/lib/export/signature";

/** Comprueba la sesión y redirige a una descarga recién firmada. */

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/iu;

/** Ruta relativa: detrás del proxy, `request.url` puede llevar el host interno. */
function redirectTo(location: string): Response {
  return new Response(null, {
    status: 303,
    headers: { Location: location, "Cache-Control": "no-store" },
  });
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ jobId: string }> },
): Promise<Response> {
  const session = await getSession();

  if (!session) return redirectTo("/login");
  if (!canPerform(session.workspace.role, "export:create"))
    return NextResponse.json({ error: "No tienes permisos para descargar." }, { status: 403 });

  const { jobId } = await context.params;
  const job = UUID.test(jobId)
    ? await prisma.exportJob.findFirst({
        where: { id: jobId, book: { workspaceId: session.workspace.id, deletedAt: null } },
        select: { id: true },
      })
    : null;

  if (!job) return NextResponse.json({ error: "El archivo no existe." }, { status: 404 });

  const expiresAt = downloadExpiry();
  const signature = signDownload({ jobId: job.id, userId: session.user.id, expiresAt });

  return redirectTo(
    `/api/exports/${job.id}/download?expires=${expiresAt}&signature=${encodeURIComponent(signature)}`,
  );
}
