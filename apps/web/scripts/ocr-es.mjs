// Proceso aislado por página. El padre limita la duración y la salida.
// Recibe solo píxeles RGBA, sin rutas de usuario ni credenciales.
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { createOCREngine } from "tesseract-wasm";
import { loadWasmBinary } from "tesseract-wasm/node";

const [width, height] = process.argv.slice(2).map(Number);
if (![width, height].every((x) => Number.isInteger(x) && x >= 10 && x <= 1801)) {
  throw new Error("Dimensiones de OCR inválidas");
}
const data = new Uint8ClampedArray(width * height * 4);
let offset = 0;
for await (const chunk of process.stdin) {
  data.set(chunk, offset);
  offset += chunk.length;
}
if (offset !== data.length) throw new Error("Página incompleta");
const model = new URL(
  import.meta.resolve("@tesseract.js-data/spa/4.0.0_best_int/spa.traineddata.gz"),
);
const engine = await createOCREngine({ wasmBinary: await loadWasmBinary() });
try {
  engine.loadModel(gunzipSync(await readFile(model)));
  engine.loadImage({ data, width, height });
  // Tesseract ya copió los píxeles al módulo WASM. Liberar el RGBA antes del reconocimiento.
  data.buffer.transfer(0);
  process.stdout.write(engine.getText());
} finally {
  engine.destroy();
}
