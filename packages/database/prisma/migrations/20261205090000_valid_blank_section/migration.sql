-- Existing empty sections remain readable through the export compatibility path.
-- New sections receive a valid Tiptap document, including those created by planning.
ALTER TABLE "book_sections"
  ALTER COLUMN "content" SET DEFAULT '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb;
