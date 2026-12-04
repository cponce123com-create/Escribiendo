import { defineConfig } from "@playwright/test";
import base from "./playwright.config";
export default defineConfig({
  ...base,
  retries: 0,
  projects: base.projects?.map((project) =>
    project.name === "chromium" ? { ...project, testDir: "./tests/capacidad" } : project,
  ),
});
