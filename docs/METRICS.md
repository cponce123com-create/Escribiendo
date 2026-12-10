# Métricas del repositorio

Generadas con `pnpm db:generate` y `node --import tsx scripts/repo-metrics.ts`.
El comando ejecuta las pruebas unitarias y descubre las E2E sin ejecutarlas.

| Métrica                                                  | Cantidad |
| -------------------------------------------------------- | -------: |
| Modelos Prisma                                           |       39 |
| Directorios de migración                                 |       20 |
| Expresiones CHECK en migraciones SQL                     |       16 |
| Rutas del App Router (páginas + handlers)                |       43 |
| Páginas                                                  |       37 |
| Handlers de ruta                                         |        6 |
| Pruebas unitarias ejecutadas                             |     1284 |
| Suites unitarias ejecutadas                              |      432 |
| Archivos unitarios versionados                           |      176 |
| Pruebas E2E descubiertas, incluida preparación           |      106 |
| Archivos E2E descubiertos                                |       20 |
| Líneas en archivos TS/TSX versionados, incluidas pruebas |   100317 |

El conteo de CHECK mide apariciones en migraciones, no el estado de la base de
datos. Las rutas son archivos del App Router y no todas tienen que ser públicas.
Los totales excluyen archivos ignorados por Git y dependencias instaladas.
