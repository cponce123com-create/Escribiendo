import { expect, it } from "vitest";
import { dataUrlToFile } from "./pasted-images";

it("convierte una imagen incrustada en un archivo con su nombre y sus bytes", async () => {
  const file = dataUrlToFile("data:image/png;base64,AQID", "Mapa");

  expect(file?.name).toBe("Mapa.png");
  expect(file?.type).toBe("image/png");
  expect([...new Uint8Array(await file!.arrayBuffer())]).toEqual([1, 2, 3]);
});

it("rechaza formatos que la biblioteca no admite y direcciones normales", () => {
  expect(dataUrlToFile("data:image/svg+xml;base64,AQID")).toBeNull();
  expect(dataUrlToFile("data:text/html;base64,AQID")).toBeNull();
  expect(dataUrlToFile("https://otra.test/a.png")).toBeNull();
});
