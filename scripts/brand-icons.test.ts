import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { expect, it } from "vitest";
import manifest from "../apps/web/src/app/manifest";

it("el favicon contiene las tres resoluciones de la E para el navegador", async () => {
  const ico = await readFile("apps/web/src/app/favicon.ico");
  expect(ico.readUInt16LE(2)).toBe(1);
  expect(ico.readUInt16LE(4)).toBe(3);
  for (const [i, size] of [16, 32, 48].entries()) {
    const entry = 6 + i * 16;
    const offset = ico.readUInt32LE(entry + 12);
    const png = ico.subarray(offset, offset + ico.readUInt32LE(entry + 8));
    expect([ico[entry], ico[entry + 1]]).toEqual([size, size]);
    expect(await sharp(png).metadata()).toMatchObject({ format: "png", width: size, height: size });
  }
});

it("los iconos instalables coinciden con el manifiesto y admiten recorte sin transparencia", async () => {
  const icons = manifest().icons!;
  expect(icons.some((icon) => icon.purpose === "maskable")).toBe(true);
  for (const icon of icons) {
    const path = new URL(icon.src, "https://example.test").pathname;
    const dir = path === "/icon.png" ? "src/app" : "public";
    const image = await sharp(`apps/web/${dir}${path}`).metadata();
    expect(`${image.width}x${image.height}`).toBe(icon.sizes);
    if (icon.purpose === "maskable") expect(image.hasAlpha).toBe(false);
  }
  expect(await sharp("apps/web/src/app/apple-icon.png").metadata()).toMatchObject({
    width: 180,
    height: 180,
    hasAlpha: false,
  });
});
