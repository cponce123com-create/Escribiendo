// Regenerar con node scripts/brand-icons.mjs desde la raíz.
// El icono 07 usa una sola silueta para Android, iOS, la PWA y el navegador.
import { writeFile } from "node:fs/promises";
import sharp from "sharp";

const android = "apps/android-reader/android/app/src/main/res";
const background = "#04514B";
const mark =
  "M55 65C87 12 183 65 228 30C215 141 98 52 65 136C102 94 163 141 194 105C173 193 91 129 65 201C116 155 185 215 228 161C211 263 107 195 55 248Z";

// El sistema recorta el fondo en los iconos adaptables. Mantener la E en el círculo seguro.
async function icon(size, radius = 54, scale = 1) {
  const offset = 138 * (1 - scale);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1104" height="1104" viewBox="0 0 276 276">
    <rect width="276" height="276" rx="${radius}" fill="${background}"/>
    <path transform="translate(${offset} ${offset}) scale(${scale})" fill="white" d="${mark}"/>
  </svg>`;
  const image = sharp(Buffer.from(svg)).resize(size);
  if (!radius) image.removeAlpha();
  return image.png().toBuffer();
}

// ICO admite una imagen PNG por tamaño, con un directorio de entradas de 16 bytes.
async function favicon() {
  const sizes = [16, 32, 48];
  const images = await Promise.all(sizes.map((size) => icon(size)));
  const header = Buffer.alloc(6 + sizes.length * 16);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(sizes.length, 4);
  let offset = header.length;
  images.forEach((image, index) => {
    const entry = 6 + 16 * index;
    header[entry] = header[entry + 1] = sizes[index];
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(image.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += image.length;
  });
  return Buffer.concat([header, ...images]);
}

await writeFile("apps/web/src/app/favicon.ico", await favicon());
await writeFile("apps/web/src/app/icon.png", await icon(512));
await writeFile("apps/web/src/app/apple-icon.png", await icon(180, 0));
await writeFile("apps/web/public/images/escribiendo-192.png", await icon(192));
await writeFile("apps/web/public/images/escribiendo-maskable.png", await icon(512, 0, 0.76));

// Android 7 conserva los lanzadores clásicos. Desde Android 8 el sistema aplica su máscara.
for (const [density, size] of Object.entries({
  mdpi: 48,
  hdpi: 72,
  xhdpi: 96,
  xxhdpi: 144,
  xxxhdpi: 192,
})) {
  const dir = `${android}/mipmap-${density}`;
  await writeFile(`${dir}/ic_launcher.png`, await icon(size));
  await writeFile(`${dir}/ic_launcher_round.png`, await icon(size, 138, 0.87));
}
await writeFile(
  `${android}/drawable-v24/ic_launcher_foreground.xml`,
  `<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="460"
    android:viewportHeight="460">
    <group android:translateX="92" android:translateY="92">
        <path android:fillColor="#FFFFFF" android:pathData="${mark}" />
    </group>
</vector>
`,
);
await writeFile(
  `${android}/values/ic_launcher_background.xml`,
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">${background}</color>
</resources>
`,
);
