import { readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { favicon, screenshot } from "../../../../src/lib/catalog.ts";

export async function thumbnail(kind, file) {
  if (kind !== "favicon" && kind !== "screenshot") throw new Error("Choose favicon or screenshot.");
  const small = kind === "favicon";
  const input = sharp(await readFile(file), { limitInputPixels: 24000000 });
  const info = await input.metadata();
  if (!["png", "jpeg", "webp"].includes(info.format))
    throw new Error("Supply a raster PNG, JPEG or WebP.");
  for (const width of small ? [64, 48, 32] : [960, 800, 640, 480]) {
    for (const quality of [84, 68, 50]) {
      const image = await input
        .clone()
        .rotate()
        .resize(width, small ? width : Math.floor(width / 3), {
          position: small ? "centre" : "north",
          fit: small ? "contain" : "cover",
          background: "#00000000",
        })
        .webp({ quality })
        .toBuffer();
      if ((small ? favicon : screenshot).safeParse(image.toString("base64")).success) return image;
    }
  }
  throw new Error("Use a smaller or simpler image.");
}
if (import.meta.main) {
  const [kind, source, destination] = process.argv.slice(2);
  if (!destination?.endsWith(".webp"))
    throw new Error("Specify kind, local input and new .webp output.");
  const bytes = await thumbnail(kind, source);
  await writeFile(destination, bytes, { mode: 0o600, flag: "wx" });
  console.log("Prepared", kind, bytes.length, "bytes. Review before uploading.");
}
