-- Enlaces de solo lectura para lectores de prueba.
-- Migración aditiva: crea una tabla nueva y no modifica datos existentes.

CREATE TABLE "book_share_links" (
    "id" UUID NOT NULL,
    "bookId" UUID NOT NULL,
    "createdById" UUID,
    "label" VARCHAR(120) NOT NULL,
    "tokenHash" VARCHAR(64) NOT NULL,
    "sectionIds" UUID[] DEFAULT ARRAY[]::UUID[],
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "lastReadAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "book_share_links_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "book_share_links_tokenHash_key" ON "book_share_links"("tokenHash");

CREATE INDEX "book_share_links_bookId_createdAt_idx" ON "book_share_links"("bookId", "createdAt");

CREATE INDEX "book_share_links_createdById_idx" ON "book_share_links"("createdById");

ALTER TABLE "book_share_links" ADD CONSTRAINT "book_share_links_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "books"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "book_share_links" ADD CONSTRAINT "book_share_links_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
