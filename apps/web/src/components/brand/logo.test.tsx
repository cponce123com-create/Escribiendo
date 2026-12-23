import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { StudioRail } from "../books/studio-rail";
import { Logo } from "./logo";

vi.mock("next/navigation", () => ({ usePathname: () => "/books" }));

it("incluye la E completa sin solicitar imágenes en acceso, panel y estudio", () => {
  for (const element of [
    <Logo key="login" inverse href="/login" />,
    <Logo key="panel" href="/dashboard" />,
    <StudioRail key="studio" />,
  ]) {
    const logo = renderToStaticMarkup(element).split("</a>")[0]!;
    expect(logo).toContain("<svg");
    expect(logo.match(/<path /g)).toHaveLength(3);
    expect(logo.match(/fill="#[a-f0-9]+"/gi)).toEqual([
      'fill="#309689"',
      'fill="#076B63"',
      'fill="#162936"',
    ]);
    expect(logo).not.toContain("<img");
  }
});
