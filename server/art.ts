import path from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";

// Turns a drawing into a PNG. The pictures for Telegram are made at the moment they're sent,
// because most of them have the time or the streak drawn in.
const font = path.join(path.dirname(fileURLToPath(import.meta.url)), "fonts/BricolageGrotesque-ExtraBold.ttf");

export const png = (svg: string, width = 800): Buffer =>
  Buffer.from(new Resvg(svg, { fitTo: { mode: "width", value: width }, font: { fontFiles: [font], loadSystemFonts: false, defaultFontFamily: "Bricolage Grotesque" } }).render().asPng());
