import { matchesCharacterContent } from "@/lib/story/character-content";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth/session";
import { assertRequestOrigin } from "@/lib/security/request-context";
import { EXCLUDED, scanBookCharacters } from "@/lib/story/book-character-scan";
import {
  analysisTaskClaimWhere,
  MAX_ANALYSIS_ATTEMPTS,
  ANALYSIS_LEASE_MS,
} from "@/lib/story/analysis-task-policy";
import { logger } from "@/lib/logger";
import { z } from "zod";
import { persistVerifiedCharacters } from "@/lib/story/verified-character-storage";
import { assertCanPerform } from "@/lib/books/permissions";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const bodySchema = z.object({ taskId: z.string().uuid() });
export async function POST(request: Request) {
  try {
    assertRequestOrigin(request);
  } catch {
    return NextResponse.json({ error: "Origen no autorizado." }, { status: 403 });
  }
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sesión requerida." }, { status: 401 });
  try {
    assertCanPerform(session.workspace.role, "story:manage");
  } catch {
    return NextResponse.json(
      { error: "No tienes permiso para analizar personajes." },
      { status: 403 },
    );
  }
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Solicitud no válida." }, { status: 400 });
  const task = await prisma.characterAnalysisTask.findFirst({
    where: {
      id: parsed.data.taskId,
      workspaceId: session.workspace.id,
      book: { workspaceId: session.workspace.id, deletedAt: null },
    },
    select: {
      id: true,
      bookId: true,
      sectionId: true,
      contentHash: true,
      status: true,
      attempts: true,
    },
  });
  if (!task) return NextResponse.json({ error: "Tarea no encontrada." }, { status: 404 });
  if (task.status === "COMPLETED" || task.status === "SUPERSEDED")
    return NextResponse.json({ status: task.status, suggestions: 0 });
  const now = new Date();
  if (task.attempts >= MAX_ANALYSIS_ATTEMPTS) {
    // Un último intento en curso conserva su ventana para terminar.
    const exhausted = await prisma.characterAnalysisTask.updateMany({
      where: {
        id: task.id,
        workspaceId: session.workspace.id,
        attempts: { gte: MAX_ANALYSIS_ATTEMPTS },
        OR: [
          { status: { in: ["PENDING", "FAILED"] } },
          { status: "PROCESSING", updatedAt: { lt: new Date(now.getTime() - ANALYSIS_LEASE_MS) } },
        ],
      },
      data: { status: "FAILED" },
    });
    return NextResponse.json({
      status: exhausted.count > 0 || task.status !== "PROCESSING" ? "FAILED" : "PROCESSING",
      suggestions: 0,
      retryable: false,
    });
  }
  const claimed = await prisma.characterAnalysisTask.updateMany({
    where: {
      AND: analysisTaskClaimWhere(task.id, session.workspace.id, now),
      attempts: task.attempts,
    },
    data: { status: "PROCESSING", attempts: { increment: 1 }, updatedAt: now },
  });
  if (!claimed.count) return NextResponse.json({ status: "PROCESSING", suggestions: 0 });
  const attempt = task.attempts + 1;
  const finishTask = async (status: "COMPLETED" | "SUPERSEDED") => {
    const result = await prisma.characterAnalysisTask.updateMany({
      where: {
        id: task.id,
        workspaceId: session.workspace.id,
        status: "PROCESSING",
        attempts: attempt,
        updatedAt: now,
      },
      data: { status, completedAt: new Date() },
    });
    if (!result.count) throw new Error("CHARACTER_TASK_SUPERSEDED");
  };
  try {
    const section = await prisma.bookSection.findFirst({
      where: {
        id: task.sectionId,
        bookId: task.bookId,
        deletedAt: null,
        isHidden: false,
        book: { workspaceId: session.workspace.id, deletedAt: null },
      },
      select: { id: true, title: true, type: true, content: true, version: true },
    });
    if (!section || !matchesCharacterContent(section.content, task.contentHash)) {
      await finishTask("SUPERSEDED");
      return NextResponse.json({ status: "SUPERSEDED", suggestions: 0 });
    }
    if (EXCLUDED.has(section.type)) {
      await finishTask("COMPLETED");
      return NextResponse.json({ status: "COMPLETED", suggestions: 0 });
    }
    const book = await prisma.book.findFirst({
      where: { id: task.bookId, workspaceId: session.workspace.id, deletedAt: null },
      select: { title: true },
    });
    if (!book) {
      await finishTask("SUPERSEDED");
      return NextResponse.json({ error: "Libro no disponible." }, { status: 404 });
    }
    const { sources, candidates, limited } = await scanBookCharacters(
      session.workspace.id,
      task.bookId,
      book.title,
    );
    const source = sources.find((row) => row.id === section.id);
    // Un análisis parcial nunca debe reemplazar las cifras verificadas del libro completo.
    if (limited || !source) {
      await finishTask("SUPERSEDED");
      return NextResponse.json({ status: "SUPERSEDED", suggestions: 0, limited: true });
    }
    if (source.version !== section.version) throw new Error("CHARACTER_SOURCE_CHANGED");
    const created = await persistVerifiedCharacters(
      session,
      task.bookId,
      sources,
      candidates,
      task.id,
      attempt,
      now,
      candidates.length <= 100,
    );
    return NextResponse.json({ status: "COMPLETED", suggestions: created });
  } catch (error) {
    if (error instanceof Error && error.message === "CHARACTER_TASK_SUPERSEDED")
      return NextResponse.json({ status: "SUPERSEDED", suggestions: 0 });
    if (error instanceof Error && error.message === "CHARACTER_SOURCE_CHANGED") {
      await prisma.characterAnalysisTask.updateMany({
        where: {
          id: task.id,
          workspaceId: session.workspace.id,
          status: "PROCESSING",
          attempts: attempt,
          updatedAt: now,
        },
        data: { status: "SUPERSEDED", completedAt: new Date() },
      });
      return NextResponse.json({ status: "SUPERSEDED", suggestions: 0 });
    }
    await prisma.characterAnalysisTask
      .updateMany({
        where: {
          id: task.id,
          status: "PROCESSING",
          workspaceId: session.workspace.id,
          attempts: attempt,
          updatedAt: now,
        },
        data: { status: "FAILED" },
      })
      .catch(() => undefined);
    logger.error("character-analysis.process-failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json(
      {
        error:
          attempt >= MAX_ANALYSIS_ATTEMPTS
            ? "El análisis agotó sus intentos. Revisa el contenido antes de volver a analizar."
            : "No se pudo analizar el contenido; la tarea queda pendiente de reintento.",
        retryable: attempt < MAX_ANALYSIS_ATTEMPTS,
      },
      { status: 500 },
    );
  }
}
