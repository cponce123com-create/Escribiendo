import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "../packages/database/src/index";
import { assertDisposableDatabase } from "./lib/e2e-database";
import {
  approveCoordinatedBook,
  createCoordinatedComment,
  lockReviewBook,
  reopenCoordinatedComment,
} from "../apps/web/src/lib/review/coordination";

const enabled = process.env.TEST_REVIEW_CONCURRENCY === "1";
const prisma = new PrismaClient();
const id = randomUUID();
let userId = "";
let workspaceId = "";
let bookId = "";
const deferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};

describe.skipIf(!enabled)("aprobación y comentarios concurrentes en PostgreSQL", () => {
  beforeAll(async () => {
    assertDisposableDatabase(process.env.DATABASE_URL ?? "");
    const user = await prisma.user.create({
      data: { email: `${id}@example.test`, name: "Prueba", passwordHash: "test" },
    });
    userId = user.id;
    const workspace = await prisma.workspace.create({
      data: { name: "Prueba", slug: `test-${id}`, ownerId: userId },
    });
    workspaceId = workspace.id;
    const book = await prisma.book.create({
      data: {
        title: "Prueba",
        authorName: "Autora",
        workspaceId,
        createdById: userId,
        status: "REVIEW",
      },
    });
    bookId = book.id;
  });
  afterAll(async () => {
    if (bookId) await prisma.book.delete({ where: { id: bookId } });
    if (workspaceId) await prisma.workspace.delete({ where: { id: workspaceId } });
    if (userId) await prisma.user.delete({ where: { id: userId } });
    await prisma.$disconnect();
  });

  it("el comentario gana si bloquea el libro antes de la aprobación", async () => {
    const locked = deferred();
    const release = deferred();
    const first = prisma.$transaction(async (tx) => {
      await lockReviewBook(tx, workspaceId, bookId);
      locked.resolve();
      await release.promise;
      return createCoordinatedComment(tx, {
        workspaceId,
        bookId,
        sectionId: null,
        authorId: userId,
        body: "Revisar",
      });
    });
    await locked.promise;
    const second = prisma.$transaction((tx) =>
      approveCoordinatedBook(tx, { workspaceId, bookId, expectedStatus: "REVIEW" }),
    );
    release.resolve();
    expect(await first).toHaveProperty("comment");
    expect(await second).toContain("comentario abierto");
    expect((await prisma.book.findUniqueOrThrow({ where: { id: bookId } })).status).toBe("REVIEW");
  });

  it("la aprobación impide que se creen o reabran comentarios después", async () => {
    await prisma.editorialComment.updateMany({
      where: { bookId },
      data: { status: "RESOLVED", resolvedAt: new Date(), resolvedById: userId },
    });
    const comment = await prisma.editorialComment.findFirstOrThrow({ where: { bookId } });
    const locked = deferred();
    const release = deferred();
    const first = prisma.$transaction(async (tx) => {
      await lockReviewBook(tx, workspaceId, bookId);
      locked.resolve();
      await release.promise;
      return approveCoordinatedBook(tx, { workspaceId, bookId, expectedStatus: "REVIEW" });
    });
    await locked.promise;
    const second = prisma.$transaction((tx) =>
      createCoordinatedComment(tx, {
        workspaceId,
        bookId,
        sectionId: null,
        authorId: userId,
        body: "Tardío",
      }),
    );
    const third = prisma.$transaction((tx) =>
      reopenCoordinatedComment(tx, { workspaceId, bookId, commentId: comment.id }),
    );
    release.resolve();
    expect(await first).toBeNull();
    expect(await second).toHaveProperty("error", expect.stringContaining("Devuelve"));
    expect(await third).toContain("Devuelve");
    expect(
      await prisma.editorialComment.count({ where: { bookId, status: "OPEN", deletedAt: null } }),
    ).toBe(0);
  });

  it("reabrir primero impide aprobar hasta resolver el comentario", async () => {
    await prisma.book.update({ where: { id: bookId }, data: { status: "REVIEW" } });
    const comment = await prisma.editorialComment.findFirstOrThrow({ where: { bookId } });
    const locked = deferred();
    const release = deferred();
    const first = prisma.$transaction(async (tx) => {
      await lockReviewBook(tx, workspaceId, bookId);
      locked.resolve();
      await release.promise;
      return reopenCoordinatedComment(tx, { workspaceId, bookId, commentId: comment.id });
    });
    await locked.promise;
    const second = prisma.$transaction((tx) =>
      approveCoordinatedBook(tx, { workspaceId, bookId, expectedStatus: "REVIEW" }),
    );
    release.resolve();
    expect(await first).toBeNull();
    expect(await second).toContain("comentario abierto");
    expect((await prisma.book.findUniqueOrThrow({ where: { id: bookId } })).status).toBe("REVIEW");
  });
});
