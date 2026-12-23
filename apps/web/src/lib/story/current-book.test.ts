import { beforeEach, expect, it, vi } from "vitest";
import type { SessionContext } from "@/lib/auth/session";
const mocks = vi.hoisted(() => ({ cookie: vi.fn(), option: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: mocks.cookie }) }));
vi.mock("./queries", () => ({ getStoryBookOption: mocks.option }));
import { resolveCurrentBook } from "./current-book";

const session = {} as SessionContext;
const books = [
  { id: "reciente", title: "PRUEBA 1" },
  { id: "novela", title: "Novela" },
];
beforeEach(() => {
  mocks.cookie.mockReturnValue(undefined);
  mocks.option.mockResolvedValue(null);
});

it("sin libro en la dirección abre el último trabajado, nunca todos mezclados", async () => {
  expect((await resolveCurrentBook(session, undefined, books))?.id).toBe("reciente");
  mocks.cookie.mockReturnValue({ value: "novela" });
  expect((await resolveCurrentBook(session, undefined, books))?.id).toBe("novela");
});
it("un libro recordado que ya no existe no rompe la página", async () => {
  mocks.cookie.mockReturnValue({ value: "borrado" });
  expect((await resolveCurrentBook(session, undefined, books))?.id).toBe("reciente");
  expect(await resolveCurrentBook(session, undefined, [])).toBeNull();
});
it("la dirección manda y ver todo es una elección explícita", async () => {
  mocks.cookie.mockReturnValue({ value: "novela" });
  mocks.option.mockResolvedValue(books[0]);
  expect((await resolveCurrentBook(session, "reciente", books))?.id).toBe("reciente");
  expect(await resolveCurrentBook(session, "all", books)).toBeNull();
});
