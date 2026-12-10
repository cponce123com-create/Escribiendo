import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { format } from "prettier";

// Ejecutar desde la raíz: node --import tsx scripts/repo-metrics.ts.
// Ejecuta las unitarias y descubre las E2E sin ejecutarlas ni conectarse a una BD.
const root = process.cwd();
const gitFiles = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
  .split("\0")
  .filter(Boolean);
const files = [...new Set([...gitFiles, "scripts/repo-metrics.ts"])];
const schema = readFileSync("packages/database/prisma/schema.prisma", "utf8");
const migrations = readdirSync("packages/database/prisma/migrations", {
  withFileTypes: true,
}).filter((entry) => entry.isDirectory());
const migrationSql = files
  .filter(
    (file) => file.startsWith("packages/database/prisma/migrations/") && file.endsWith(".sql"),
  )
  .map((file) => readFileSync(file, "utf8").replace(/--[^\n]*/gu, ""))
  .join("\n");
const routes = files.filter((file) =>
  /^apps\/web\/src\/app\/(?:.*\/)?(page|route)\.tsx?$/u.test(file),
);
const pages = routes.filter((file) => /\/page\.tsx?$/u.test(file));
const api = routes.filter((file) => /\/route\.tsx?$/u.test(file));
const sourceFiles = files.filter((file) => /\.tsx?$/u.test(file));
const lines = sourceFiles.reduce((total, file) => {
  const source = readFileSync(path.join(root, file), "utf8");
  return total + (source.length ? source.split("\n").length - Number(source.endsWith("\n")) : 0);
}, 0);
const temporary = mkdtempSync(path.join(tmpdir(), "escribiendo-metricas-"));
let unit: { numTotalTests: number; numTotalTestSuites: number };
try {
  const unitReport = path.join(temporary, "unit.json");
  execFileSync(
    "corepack",
    ["pnpm", "exec", "vitest", "run", "--reporter=json", `--outputFile=${unitReport}`],
    {
      encoding: "utf8",
      maxBuffer: 20_000_000,
    },
  );
  unit = JSON.parse(readFileSync(unitReport, "utf8")) as typeof unit;
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
const e2e = JSON.parse(
  execFileSync("corepack", ["pnpm", "exec", "playwright", "test", "--list", "--reporter=json"], {
    encoding: "utf8",
    maxBuffer: 20_000_000,
    env: {
      ...process.env,
      CI: "",
      E2E_SETUP_TOKEN: "token-local-de-metricas-sin-credenciales-123",
    },
  }),
) as { stats: { skipped: number }; suites: Array<{ file: string }> };

const report = `# Métricas del repositorio

Generadas con \`pnpm db:generate\` y \`node --import tsx scripts/repo-metrics.ts\`.
El comando ejecuta las pruebas unitarias y descubre las E2E sin ejecutarlas.

| Métrica | Cantidad |
| --- | ---: |
| Modelos Prisma | ${(schema.match(/^model\s+\w+/gmu) ?? []).length} |
| Directorios de migración | ${migrations.length} |
| Expresiones CHECK en migraciones SQL | ${(migrationSql.match(/\bCHECK\s*\(/giu) ?? []).length} |
| Rutas del App Router (páginas + handlers) | ${routes.length} |
| Páginas | ${pages.length} |
| Handlers de ruta | ${api.length} |
| Pruebas unitarias ejecutadas | ${unit.numTotalTests} |
| Suites unitarias ejecutadas | ${unit.numTotalTestSuites} |
| Archivos unitarios versionados | ${files.filter((file) => /^(apps|packages|scripts)\/.*\.test\.ts$/u.test(file)).length} |
| Pruebas E2E descubiertas, incluida preparación | ${e2e.stats.skipped} |
| Archivos E2E descubiertos | ${e2e.suites.length} |
| Líneas en archivos TS/TSX versionados, incluidas pruebas | ${lines} |

El conteo de CHECK mide apariciones en migraciones, no el estado de la base de
datos. Las rutas son archivos del App Router y no todas tienen que ser públicas.
Los totales excluyen archivos ignorados por Git y dependencias instaladas.
`;
writeFileSync("docs/METRICS.md", await format(report, { parser: "markdown" }), "utf8");
process.stdout.write("Métricas actualizadas en docs/METRICS.md.\n");
