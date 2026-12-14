CREATE TABLE "editorial_preferences" (
  "workspaceId" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "favorite" TEXT,
  "imprint" TEXT,
  PRIMARY KEY ("workspaceId", "userId"),
  FOREIGN KEY ("workspaceId", "userId") REFERENCES "workspace_members" ("workspaceId", "userId") ON DELETE CASCADE ON UPDATE CASCADE
);
