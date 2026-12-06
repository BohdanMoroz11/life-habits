import type { Mood } from "./types.ts";

// Cinder: a lump of coal whose flame depends on the habits getting done.
// Drawn as an SVG string so the app (inline) and the server (PNG for Telegram, app icon) share one drawing.

const LIGHT = "#fff7ea";
const EMBER = "#ff6a3d";

interface Look {
  flame: number; // 0 = out
  eyes: "arc" | "open" | "side" | "up" | "wide" | "shut" | "lid" | "lidside";
  mouth: "grin" | "smile" | "flat" | "wavy" | "gasp" | "frown" | "pout";
  arms: "up" | "down" | "raised" | "crossed" | "limp";
  brows?: boolean;
  sweat?: number;
  tears?: boolean;
  smoke?: boolean;
  ice?: boolean;
  grey?: boolean;
  sparks?: boolean;
}

const LOOKS: Record<Mood, Look> = {
  happy: { flame: 1.18, eyes: "arc", mouth: "grin", arms: "up", sparks: true },
  hopeful: { flame: 1, eyes: "open", mouth: "smile", arms: "down" },
  uneasy: { flame: 0.8, eyes: "side", mouth: "flat", arms: "down" },
  worried: { flame: 0.6, eyes: "up", mouth: "wavy", arms: "down", brows: true, sweat: 1 },
  panic: { flame: 0.36, eyes: "wide", mouth: "gasp", arms: "raised", brows: true, sweat: 2 },
  ash: { flame: 0, eyes: "shut", mouth: "frown", arms: "limp", tears: true, smoke: true, grey: true },
  frozen: { flame: 0.55, eyes: "lid", mouth: "flat", arms: "down", ice: true },
  sulk: { flame: 0.45, eyes: "lidside", mouth: "pout", arms: "crossed" },
};

const FLAME = "M0 0 C-34 -4 -42 -44 -15 -68 C-13 -53 -3 -51 -1 -90 C23 -66 41 -41 31 -15 C27 -4 14 0 0 0 Z";

function eye(cx: number, look: Look): string {
  const y = 160;
  const stroke = `fill="none" stroke="${LIGHT}" stroke-width="6" stroke-linecap="round"`;
  if (look.eyes === "arc") return `<path d="M${cx - 14} ${y + 4} Q${cx} ${y - 14} ${cx + 14} ${y + 4}" ${stroke}/>`;
  if (look.eyes === "shut") return `<path d="M${cx - 13} ${y - 3} Q${cx} ${y + 10} ${cx + 13} ${y - 3}" ${stroke}/>`;
  const wide = look.eyes === "wide";
  const rx = wide ? 17 : 15;
  const ry = wide ? 21 : 18;
  const [dx, dy, r] =
    look.eyes === "side" ? [6, 2, 7.5] : look.eyes === "up" ? [0, -7, 6.5] : look.eyes === "wide" ? [0, -2, 4] : look.eyes === "lidside" ? [-6, 5, 7] : look.eyes === "lid" ? [0, 4, 7] : [0, -1, 8];
  const lid = look.eyes === "lid" || look.eyes === "lidside";
  return `<ellipse cx="${cx}" cy="${y}" rx="${rx}" ry="${ry}" fill="${LIGHT}"/>
<circle cx="${cx + dx}" cy="${y + dy}" r="${r}" fill="#1b1620"/>
<circle cx="${cx + dx + r * 0.35}" cy="${y + dy - r * 0.4}" r="${r * 0.3}" fill="${LIGHT}"/>
${lid ? `<path d="M${cx - rx - 2} ${y - ry - 2} h${rx * 2 + 4} v${ry + 2} h-${rx * 2 + 4} Z" fill="url(#cb)"/><path d="M${cx - rx - 1} ${y} h${rx * 2 + 2}" stroke="#15111a" stroke-width="3" stroke-linecap="round"/>` : ""}`;
}

function mouth(look: Look): string {
  const stroke = `fill="none" stroke="${LIGHT}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"`;
  switch (look.mouth) {
    case "grin":
      return `<path d="M103 183 Q120 208 137 183 Z" fill="${EMBER}" stroke="${LIGHT}" stroke-width="4" stroke-linejoin="round"/>`;
    case "smile":
      return `<path d="M107 185 Q120 197 133 185" ${stroke}/>`;
    case "flat":
      return `<path d="M110 190 H130" ${stroke}/>`;
    case "wavy":
      return `<path d="M104 191 q5.5 -8 11 0 t11 0 t11 0" ${stroke}/>`;
    case "gasp":
      return `<ellipse cx="120" cy="193" rx="9" ry="12" fill="${EMBER}" stroke="${LIGHT}" stroke-width="4"/>`;
    case "frown":
      return `<path d="M107 196 Q120 183 133 196" ${stroke}/>`;
    case "pout":
      return `<path d="M111 192 Q119 186 128 191" ${stroke}/>`;
  }
}

function arms(look: Look): string {
  const a = `fill="none" stroke="url(#cb)" stroke-width="13" stroke-linecap="round"`;
  switch (look.arms) {
    case "up":
      return `<path d="M66 168 Q44 156 42 132" ${a}/><path d="M174 168 Q196 156 198 132" ${a}/>`;
    case "raised":
      return `<path d="M66 166 Q42 160 36 140" ${a}/><path d="M174 166 Q198 160 204 140" ${a}/>`;
    case "crossed":
      return `<path d="M70 206 Q110 220 152 203" fill="none" stroke="#3d3348" stroke-width="13" stroke-linecap="round"/><path d="M170 206 Q130 220 90 204" fill="none" stroke="#6a5b78" stroke-width="11" stroke-linecap="round"/>`;
    case "limp":
      return `<path d="M64 176 Q52 196 54 214" ${a}/><path d="M176 176 Q188 196 186 214" ${a}/>`;
    default:
      return `<path d="M64 176 Q48 188 46 204" ${a}/><path d="M176 176 Q192 188 194 204" ${a}/>`;
  }
}

const drop = (x: number, y: number, s = 1, fill = "#9fdcff") =>
  `<path transform="translate(${x} ${y}) scale(${s})" d="M0 -11 C7 -2 8 2 8 5 A8 8 0 0 1 -8 5 C-8 2 -7 -2 0 -11 Z" fill="${fill}"/>`;

/** The inside of the drawing, in a 240 x 260 box. */
export function cinderInner(mood: Mood): string {
  const k = LOOKS[mood];
  const lit = Math.min(1, k.flame);
  const body = k.grey ? ["#68626e", "#45404b"] : ["#5a4d66", "#2c2535"];
  return `<defs>
<linearGradient id="cb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${body[0]}"/><stop offset="1" stop-color="${body[1]}"/></linearGradient>
<radialGradient id="cg"><stop offset="0" stop-color="#ffb347" stop-opacity=".55"/><stop offset=".5" stop-color="#ff7a1a" stop-opacity=".18"/><stop offset="1" stop-color="#ff7a1a" stop-opacity="0"/></radialGradient>
<radialGradient id="cc"><stop offset="0" stop-color="#ff7a1a" stop-opacity=".8"/><stop offset="1" stop-color="#ff7a1a" stop-opacity="0"/></radialGradient>
<linearGradient id="ci" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d9f3ff" stop-opacity=".55"/><stop offset=".5" stop-color="#8fd3ff" stop-opacity=".28"/><stop offset="1" stop-color="#5fb4ee" stop-opacity=".42"/></linearGradient>
</defs>
${k.flame ? `<circle class="cinder-glow" cx="120" cy="${112 - 30 * k.flame}" r="${104 * (0.45 + k.flame * 0.55)}" fill="url(#cg)"/>` : ""}
<ellipse cx="120" cy="238" rx="62" ry="8" fill="#000" opacity=".28"/>
${k.arms === "crossed" ? "" : arms(k)}
<ellipse cx="96" cy="230" rx="17" ry="10" fill="${body[1]}"/><ellipse cx="144" cy="230" rx="17" ry="10" fill="${body[1]}"/>
<path d="M60 152 C56 120 84 104 118 105 C154 103 184 118 186 152 C190 184 178 216 150 223 C128 229 98 229 82 221 C60 210 58 178 60 152 Z" fill="url(#cb)" stroke="#7b6c8a" stroke-opacity=".55" stroke-width="2"/>
<path d="M76 128 C90 112 112 109 126 110 C108 116 92 126 82 144 Z" fill="#fff" opacity=".07"/>
<path d="M158 206 l12 -14 l-3 16 Z M70 196 l8 12 l-10 -2 Z" fill="#000" opacity=".18"/>
${k.grey ? "" : `<path d="M150 122 l10 9 l-4 9 M74 186 l8 5 l-2 9" fill="none" stroke="#ff8a1f" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" opacity="${0.25 + lit * 0.6}"/>`}
${k.grey ? "" : `<ellipse cx="80" cy="182" rx="15" ry="10" fill="url(#cc)" opacity="${0.25 + lit * 0.6}"/><ellipse cx="160" cy="182" rx="15" ry="10" fill="url(#cc)" opacity="${0.25 + lit * 0.6}"/>`}
${k.brows ? `<path d="M82 136 L108 129 M158 136 L132 129" stroke="${LIGHT}" stroke-width="5" stroke-linecap="round"/>` : ""}
${eye(98, k)}${eye(142, k)}
${mouth(k)}
${k.arms === "crossed" ? arms(k) : ""}
${k.tears ? drop(86, 186, 0.9) + drop(154, 190, 0.75) : ""}
${k.sweat ? drop(184, 124, 0.9) : ""}${k.sweat === 2 ? drop(52, 136, 0.7) + drop(196, 152, 0.55) : ""}
${
  k.flame
    ? `<g transform="translate(120 109)"><g class="cinder-flame"><g transform="scale(${k.flame})">
<path d="${FLAME}" fill="#ff6a1a"/><path d="${FLAME}" transform="translate(1 0) scale(.68)" fill="#ffb020"/><path d="${FLAME}" transform="translate(1 0) scale(.38)" fill="#fff1a8"/></g></g></g>`
    : `<circle cx="120" cy="106" r="5" fill="#8a2b16"/>`
}
${k.smoke ? `<path class="cinder-smoke" d="M120 98 c-12 -14 12 -22 0 -38 c-9 -12 9 -20 2 -34" fill="none" stroke="#a79fb3" stroke-width="5" stroke-linecap="round" opacity=".75"/>` : ""}
${k.sparks ? `<g fill="#ffc94d"><circle cx="58" cy="60" r="3.5"/><circle cx="186" cy="48" r="3"/><circle cx="74" cy="26" r="2.5"/><circle cx="170" cy="86" r="2.5"/><circle cx="46" cy="98" r="2"/></g>` : ""}
${
  k.ice
    ? `<rect x="34" y="34" width="172" height="210" rx="26" fill="url(#ci)" stroke="#d9f3ff" stroke-width="3"/>
<path d="M54 62 L84 48 M52 84 L64 78" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".75"/>
<path d="M176 222 l14 -8 M150 232 l34 -4" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".45"/>
<g stroke="#fff" stroke-width="2.5" stroke-linecap="round" opacity=".9"><path d="M212 26 v16 M204 34 h16 M206.500 28.500 l11 11 M217.500 28.500 l-11 11"/><path d="M24 122 v12 M18 128 h12"/></g>`
    : ""
}`;
}

/** A standalone SVG. `scene` adds the dark rounded backdrop used for Telegram pictures and the app icon. */
export function cinderSvg(mood: Mood, opts: { size?: number; scene?: "card" | "icon" } = {}): string {
  const size = opts.size ?? 240;
  if (!opts.scene) return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 260" width="${size}" height="${(size * 260) / 240}" role="img" aria-label="Cinder, ${mood}">${cinderInner(mood)}</svg>`;
  const bg = mood === "frozen" ? ["#22364a", "#151c2b"] : mood === "ash" ? ["#2b2930", "#17151b"] : mood === "happy" ? ["#4a2a22", "#1d1a24"] : ["#2e2636", "#1a1720"];
  const icon = opts.scene === "icon";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="${size}" height="${size}">
<defs><radialGradient id="bg" cx=".5" cy=".4" r=".75"><stop offset="0" stop-color="${bg[0]}"/><stop offset="1" stop-color="${bg[1]}"/></radialGradient></defs>
<rect width="400" height="400" fill="url(#bg)"/>
<g transform="${icon ? "translate(26 34) scale(1.45)" : "translate(62 54) scale(1.15)"}">${cinderInner(mood)}</g></svg>`;
}
