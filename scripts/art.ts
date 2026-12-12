// Renders the app icons from shared/cinder.ts. Run with `npm run art` after changing the drawing.
// With a folder as argument it also writes contact sheets there, to look over every Telegram picture and every face at once:
//   npm run art -- /some/folder
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LOOKS, cinderInner, iconSvg } from "../shared/cinder.ts";
import { SAMPLE, allPosters } from "../shared/posters.ts";
import { png } from "../server/art.ts";
import type { Mood } from "../shared/types.ts";

const pub = path.join(path.dirname(fileURLToPath(import.meta.url)), "../web/public");
fs.writeFileSync(path.join(pub, "icon.svg"), iconSvg());
fs.writeFileSync(path.join(pub, "icon-180.png"), png(iconSvg(), 180));
fs.writeFileSync(path.join(pub, "icon-512.png"), png(iconSvg(), 512));

/** Drawings share gradient ids, so each cell of a sheet gets its own. */
const cell = (inner: string, i: number, x: number, y: number, k: number, w = 800, h = 800) =>
  `<svg x="${x}" y="${y}" width="${w * k}" height="${h * k}" viewBox="0 0 ${w} ${h}">${inner.replaceAll('id="', `id="n${i}-`).replaceAll("url(#", `url(#n${i}-`)}</svg>`;

const out = process.argv[2];
if (out) {
  fs.mkdirSync(out, { recursive: true });
  const posters = allPosters();
  const PER = 12; // 4 x 3 per sheet
  for (let s = 0; s * PER < posters.length; s++) {
    const cells = posters.slice(s * PER, s * PER + PER).map((p, i) => cell(p.draw(SAMPLE), i, (i % 4) * 400, Math.floor(i / 4) * 400, 0.5));
    fs.writeFileSync(path.join(out, `posters-${s + 1}.png`), png(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1200" width="1600" height="1200"><rect width="1600" height="1200" fill="#000"/>${cells.join("")}</svg>`, 1600));
  }
  const faces = (Object.keys(LOOKS) as Mood[]).flatMap((m) => LOOKS[m].map((_, v) => cinderInner(m, v)));
  const rows = Math.ceil(faces.length / 7);
  const cells = faces.map((f, i) => cell(f, i, (i % 7) * 240, Math.floor(i / 7) * 260, 1, 240, 260));
  fs.writeFileSync(path.join(out, "faces.png"), png(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1680 ${rows * 260}" width="1680" height="${rows * 260}"><rect width="1680" height="${rows * 260}" fill="#1d1a24"/>${cells.join("")}</svg>`, 1680));
  console.log(`${posters.length} pictures and ${faces.length} faces drawn to ${out}`);
}
console.log("Icons rendered.");
