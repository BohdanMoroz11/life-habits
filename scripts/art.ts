// Renders Cinder to PNG: one picture per mood for Telegram, plus the app icons. Run with `npm run art` after changing shared/cinder.ts.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import { cinderSvg } from "../shared/cinder.ts";
import type { Mood } from "../shared/types.ts";

const pub = path.join(path.dirname(fileURLToPath(import.meta.url)), "../web/public");
const MOODS: Mood[] = ["happy", "hopeful", "uneasy", "worried", "panic", "ash", "frozen", "sulk"];

const png = (svg: string, width: number) => new Resvg(svg, { fitTo: { mode: "width", value: width } }).render().asPng();

fs.mkdirSync(path.join(pub, "cinder"), { recursive: true });
for (const m of MOODS) fs.writeFileSync(path.join(pub, "cinder", `${m}.png`), png(cinderSvg(m, { scene: "card" }), 640));

const icon = cinderSvg("hopeful", { scene: "icon" });
fs.writeFileSync(path.join(pub, "icon.svg"), icon);
fs.writeFileSync(path.join(pub, "icon-180.png"), png(icon, 180));
fs.writeFileSync(path.join(pub, "icon-512.png"), png(icon, 512));

// A contact sheet for eyeballing every mood at once (not served).
if (process.argv[2]) {
  const cells = MOODS.map((m, i) => `<g transform="translate(${(i % 4) * 400} ${Math.floor(i / 4) * 400})">${cinderSvg(m, { scene: "card", size: 400 }).replaceAll('id="', `id="${m}`).replaceAll("url(#", `url(#${m}`)}</g>`);
  fs.writeFileSync(process.argv[2], png(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 800" width="1600" height="800">${cells.join("")}</svg>`, 1600));
}
console.log("Cinder rendered.");
