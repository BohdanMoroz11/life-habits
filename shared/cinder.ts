import type { Mood } from "./types.ts";

// Cinder: a lump of coal whose flame depends on the habits getting done.
// Drawn as an SVG string so the app (inline) and the server (pictures for Telegram, app icon) share one drawing.

const LIGHT = "#fff7ea";
const EMBER = "#ff6a3d";
const INK = "#1b1620";

export interface Look {
  flame: number; // 0 = out
  eyes: "arc" | "open" | "side" | "left" | "up" | "down" | "wide" | "big" | "shut" | "lid" | "lidside" | "squint" | "wink";
  mouth: "grin" | "open" | "smile" | "smirk" | "flat" | "wavy" | "gasp" | "o" | "teeth" | "frown" | "pout";
  arms: "up" | "down" | "raised" | "crossed" | "limp" | "wave" | "hips" | "point" | "cheeks" | "none";
  brows?: "worry" | "angry" | "raise";
  wear?: "hat" | "shades" | "scarf" | "band";
  sweat?: number;
  tears?: boolean;
  smoke?: boolean;
  ice?: boolean;
  grey?: boolean;
  sparks?: boolean;
  glow?: boolean; // the halo around the flame; off on bright backgrounds
  shadow?: boolean; // the shadow under his feet; off when he isn't standing
}

/** Several looks per mood, so the same state doesn't always show the same face. The first one is the plainest. */
export const LOOKS: Record<Mood, Look[]> = {
  happy: [
    { flame: 1.18, eyes: "arc", mouth: "grin", arms: "up", sparks: true },
    { flame: 1.18, eyes: "wink", mouth: "open", arms: "wave", sparks: true },
    { flame: 1.22, eyes: "arc", mouth: "open", arms: "up", wear: "hat", sparks: true },
    { flame: 1.15, eyes: "open", mouth: "smirk", arms: "hips", wear: "shades", sparks: true },
  ],
  hopeful: [
    { flame: 1, eyes: "open", mouth: "smile", arms: "down" },
    { flame: 1, eyes: "open", mouth: "smile", arms: "wave" },
    { flame: 1, eyes: "side", mouth: "smirk", arms: "hips" },
    { flame: 1.05, eyes: "big", mouth: "smile", arms: "down" },
    { flame: 1, eyes: "open", mouth: "grin", arms: "up", wear: "band" },
  ],
  uneasy: [
    { flame: 0.8, eyes: "side", mouth: "flat", arms: "down" },
    { flame: 0.8, eyes: "left", mouth: "flat", arms: "hips", brows: "raise" },
    { flame: 0.78, eyes: "squint", mouth: "pout", arms: "crossed" },
    { flame: 0.8, eyes: "down", mouth: "wavy", arms: "down" },
  ],
  worried: [
    { flame: 0.6, eyes: "up", mouth: "wavy", arms: "down", brows: "worry", sweat: 1 },
    { flame: 0.58, eyes: "big", mouth: "frown", arms: "down", brows: "worry" },
    { flame: 0.6, eyes: "side", mouth: "teeth", arms: "cheeks", brows: "worry", sweat: 1 },
    { flame: 0.55, eyes: "lid", mouth: "flat", arms: "hips", brows: "angry" },
  ],
  panic: [
    { flame: 0.36, eyes: "wide", mouth: "gasp", arms: "raised", brows: "worry", sweat: 2 },
    { flame: 0.34, eyes: "wide", mouth: "teeth", arms: "cheeks", brows: "worry", sweat: 2 },
    { flame: 0.3, eyes: "big", mouth: "o", arms: "raised", brows: "worry", sweat: 1 },
  ],
  ash: [
    { flame: 0, eyes: "shut", mouth: "frown", arms: "limp", tears: true, smoke: true, grey: true },
    { flame: 0, eyes: "down", mouth: "wavy", arms: "limp", smoke: true, grey: true, brows: "worry" },
  ],
  frozen: [
    { flame: 0.55, eyes: "lid", mouth: "flat", arms: "down", ice: true },
    { flame: 0.5, eyes: "wide", mouth: "o", arms: "down", ice: true },
  ],
  sulk: [
    { flame: 0.45, eyes: "lidside", mouth: "pout", arms: "crossed" },
    { flame: 0.45, eyes: "squint", mouth: "flat", arms: "crossed" },
    { flame: 0.42, eyes: "lid", mouth: "pout", arms: "hips" },
  ],
};

const FLAME = "M0 0 C-34 -4 -42 -44 -15 -68 C-13 -53 -3 -51 -1 -90 C23 -66 41 -41 31 -15 C27 -4 14 0 0 0 Z";

function eye(cx: number, look: Look): string {
  const y = 160;
  const stroke = `fill="none" stroke="${LIGHT}" stroke-width="6" stroke-linecap="round"`;
  const kind = look.eyes === "wink" ? (cx < 120 ? "open" : "arc") : look.eyes;
  if (kind === "arc") return `<path d="M${cx - 14} ${y + 4} Q${cx} ${y - 14} ${cx + 14} ${y + 4}" ${stroke}/>`;
  if (kind === "shut") return `<path d="M${cx - 13} ${y - 3} Q${cx} ${y + 10} ${cx + 13} ${y - 3}" ${stroke}/>`;
  if (kind === "squint") return `<path d="M${cx - 14} ${y} H${cx + 14}" ${stroke}/><circle cx="${cx + 3}" cy="${y + 6}" r="3.500" fill="${LIGHT}"/>`;
  const big = kind === "big";
  const rx = kind === "wide" ? 17 : big ? 18 : 15;
  const ry = kind === "wide" ? 21 : big ? 22 : 18;
  const where: Record<string, [number, number, number]> = { side: [6, 2, 7.5], left: [-6, 2, 7.5], up: [0, -7, 6.5], down: [0, 8, 7], wide: [0, -2, 4], big: [0, 1, 12], lidside: [-6, 5, 7], lid: [0, 4, 7] };
  const [dx, dy, r] = where[kind] ?? [0, -1, 8];
  const lid = kind === "lid" || kind === "lidside";
  return `<ellipse cx="${cx}" cy="${y}" rx="${rx}" ry="${ry}" fill="${LIGHT}"/>
<circle cx="${cx + dx}" cy="${y + dy}" r="${r}" fill="${INK}"/>
<circle cx="${cx + dx + r * 0.35}" cy="${y + dy - r * 0.4}" r="${r * 0.3}" fill="${LIGHT}"/>
${big ? `<circle cx="${cx + dx - 4}" cy="${y + dy + 5}" r="2.200" fill="${LIGHT}"/>` : ""}
${lid ? `<path d="M${cx - rx - 2} ${y - ry - 2} h${rx * 2 + 4} v${ry + 2} h-${rx * 2 + 4} Z" fill="url(#cb)"/><path d="M${cx - rx - 1} ${y} h${rx * 2 + 2}" stroke="#15111a" stroke-width="3" stroke-linecap="round"/>` : ""}`;
}

function mouth(look: Look): string {
  const stroke = `fill="none" stroke="${LIGHT}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"`;
  switch (look.mouth) {
    case "grin":
      return `<path d="M103 183 Q120 208 137 183 Z" fill="${EMBER}" stroke="${LIGHT}" stroke-width="4" stroke-linejoin="round"/>`;
    case "open":
      return `<path d="M100 181 Q120 216 140 181 Z" fill="#7a1f12" stroke="${LIGHT}" stroke-width="4" stroke-linejoin="round"/><ellipse cx="120" cy="201" rx="9" ry="5" fill="${EMBER}"/>`;
    case "smile":
      return `<path d="M107 185 Q120 197 133 185" ${stroke}/>`;
    case "smirk":
      return `<path d="M108 189 Q124 197 135 182" ${stroke}/>`;
    case "flat":
      return `<path d="M110 190 H130" ${stroke}/>`;
    case "wavy":
      return `<path d="M104 191 q5.500 -8 11 0 t11 0 t11 0" ${stroke}/>`;
    case "gasp":
      return `<ellipse cx="120" cy="193" rx="9" ry="12" fill="${EMBER}" stroke="${LIGHT}" stroke-width="4"/>`;
    case "o":
      return `<circle cx="120" cy="191" r="6" fill="${EMBER}" stroke="${LIGHT}" stroke-width="4"/>`;
    case "teeth":
      return `<rect x="103" y="182" width="34" height="15" rx="6" fill="${LIGHT}" stroke="${INK}" stroke-width="2"/><path d="M111.500 182 v15 M120 182 v15 M128.500 182 v15 M103 189.500 h34" stroke="${INK}" stroke-width="1.800"/>`;
    case "frown":
      return `<path d="M107 196 Q120 183 133 196" ${stroke}/>`;
    case "pout":
      return `<path d="M111 192 Q119 186 128 191" ${stroke}/>`;
  }
}

/** Arms that hang behind the body. */
function armsBehind(look: Look): string {
  const a = `fill="none" stroke="url(#cb)" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"`;
  const down = { l: `<path d="M64 176 Q48 188 46 204" ${a}/>`, r: `<path d="M176 176 Q192 188 194 204" ${a}/>` };
  switch (look.arms) {
    case "up":
      return `<path d="M66 168 Q44 156 42 132" ${a}/><path d="M174 168 Q196 156 198 132" ${a}/>`;
    case "raised":
      return `<path d="M66 166 Q42 160 36 140" ${a}/><path d="M174 166 Q198 160 204 140" ${a}/>`;
    case "limp":
      return `<path d="M64 176 Q52 196 54 214" ${a}/><path d="M176 176 Q188 196 186 214" ${a}/>`;
    case "wave":
      return `${down.l}<path d="M174 168 Q200 154 202 124" ${a}/>`;
    case "point":
      return `${down.l}<path d="M174 170 Q200 164 228 142" ${a}/>`;
    case "hips":
      return `<path d="M66 164 L38 186 L66 206" ${a}/><path d="M174 164 L202 186 L174 206" ${a}/>`;
    case "down":
      return down.l + down.r;
    default:
      return "";
  }
}

/** Arms that go across the front. */
function armsFront(look: Look): string {
  if (look.arms === "crossed")
    return `<path d="M70 206 Q110 220 152 203" fill="none" stroke="#3d3348" stroke-width="13" stroke-linecap="round"/><path d="M170 206 Q130 220 90 204" fill="none" stroke="#6a5b78" stroke-width="11" stroke-linecap="round"/>`;
  if (look.arms === "cheeks")
    return `<path d="M56 204 Q34 178 76 180" fill="none" stroke="#6a5b78" stroke-width="11" stroke-linecap="round"/><path d="M184 204 Q206 178 164 180" fill="none" stroke="#6a5b78" stroke-width="11" stroke-linecap="round"/>`;
  return "";
}

function brows(look: Look): string {
  const s = `stroke="${LIGHT}" stroke-width="5" stroke-linecap="round" fill="none"`;
  if (look.brows === "worry") return `<path d="M82 136 L108 129 M158 136 L132 129" ${s}/>`;
  if (look.brows === "angry") return `<path d="M82 127 L110 137 M158 127 L130 137" ${s}/>`;
  if (look.brows === "raise") return `<path d="M84 134 H110 M130 126 Q144 118 158 127" ${s}/>`;
  return "";
}

function wear(look: Look): string {
  switch (look.wear) {
    case "hat":
      return `<g transform="rotate(-24 82 112)"><path d="M60 114 L82 50 L104 114 Z" fill="#ff4d8d"/><path d="M67 93 L97 93 L100 103 L64 103 Z M74 72 L90 72 L93 81 L71 81 Z" fill="#ffd23f"/><ellipse cx="82" cy="114" rx="23" ry="5" fill="#d92b6c"/><circle cx="82" cy="49" r="8" fill="#ffd23f"/></g>`;
    case "shades":
      return `<path d="M62 150 H178" stroke="#0d0b10" stroke-width="5" stroke-linecap="round"/><rect x="73" y="144" width="45" height="30" rx="11" fill="#0d0b10"/><rect x="122" y="144" width="45" height="30" rx="11" fill="#0d0b10"/><path d="M82 152 l9 -4 M131 152 l9 -4" stroke="#fff" stroke-width="3.500" stroke-linecap="round" opacity=".55"/>`;
    case "scarf":
      return `<path d="M152 208 L164 246 L178 240 L168 204 Z" fill="#c92a20"/><path d="M63 198 C90 220 150 220 177 198" fill="none" stroke="#e5362b" stroke-width="17" stroke-linecap="round"/><path d="M84 207 l-3 12 M108 213 l-1 12 M132 213 l1 12 M156 207 l3 12" stroke="#fff7ea" stroke-width="3" opacity=".7"/>`;
    case "band":
      return `<path d="M66 134 C90 117 150 117 174 134" fill="none" stroke="#e5362b" stroke-width="12" stroke-linecap="round"/><path d="M70 131 C92 116 148 116 170 131" fill="none" stroke="#fff7ea" stroke-width="2.500" opacity=".8"/>`;
    default:
      return "";
  }
}

const drop = (x: number, y: number, s = 1, fill = "#9fdcff") =>
  `<path transform="translate(${x} ${y}) scale(${s})" d="M0 -11 C7 -2 8 2 8 5 A8 8 0 0 1 -8 5 C-8 2 -7 -2 0 -11 Z" fill="${fill}"/>`;

/** Cinder with any look, in a 240 x 260 box. */
export function drawCinder(k: Look): string {
  const lit = Math.min(1, k.flame);
  const body = k.grey ? ["#68626e", "#45404b"] : ["#5a4d66", "#2c2535"];
  return `<defs>
<linearGradient id="cb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${body[0]}"/><stop offset="1" stop-color="${body[1]}"/></linearGradient>
<radialGradient id="cg"><stop offset="0" stop-color="#ffb347" stop-opacity=".55"/><stop offset=".5" stop-color="#ff7a1a" stop-opacity=".18"/><stop offset="1" stop-color="#ff7a1a" stop-opacity="0"/></radialGradient>
<radialGradient id="cc"><stop offset="0" stop-color="#ff7a1a" stop-opacity=".8"/><stop offset="1" stop-color="#ff7a1a" stop-opacity="0"/></radialGradient>
<linearGradient id="ci" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d9f3ff" stop-opacity=".55"/><stop offset=".5" stop-color="#8fd3ff" stop-opacity=".28"/><stop offset="1" stop-color="#5fb4ee" stop-opacity=".42"/></linearGradient>
</defs>
${k.flame && k.glow !== false ? `<circle class="cinder-glow" cx="120" cy="${112 - 30 * k.flame}" r="${104 * (0.45 + k.flame * 0.55)}" fill="url(#cg)"/>` : ""}
${k.shadow === false ? "" : `<ellipse cx="120" cy="238" rx="62" ry="8" fill="#000" opacity=".28"/>`}
${armsBehind(k)}
<ellipse cx="96" cy="230" rx="17" ry="10" fill="${body[1]}"/><ellipse cx="144" cy="230" rx="17" ry="10" fill="${body[1]}"/>
<path d="M60 152 C56 120 84 104 118 105 C154 103 184 118 186 152 C190 184 178 216 150 223 C128 229 98 229 82 221 C60 210 58 178 60 152 Z" fill="url(#cb)" stroke="#7b6c8a" stroke-opacity=".55" stroke-width="2"/>
<path d="M76 128 C90 112 112 109 126 110 C108 116 92 126 82 144 Z" fill="#fff" opacity=".07"/>
<path d="M158 206 l12 -14 l-3 16 Z M70 196 l8 12 l-10 -2 Z" fill="#000" opacity=".18"/>
${k.grey ? "" : `<path d="M150 122 l10 9 l-4 9 M74 186 l8 5 l-2 9" fill="none" stroke="#ff8a1f" stroke-width="2.500" stroke-linecap="round" stroke-linejoin="round" opacity="${0.25 + lit * 0.6}"/>`}
${k.grey ? "" : `<ellipse cx="80" cy="182" rx="15" ry="10" fill="url(#cc)" opacity="${0.25 + lit * 0.6}"/><ellipse cx="160" cy="182" rx="15" ry="10" fill="url(#cc)" opacity="${0.25 + lit * 0.6}"/>`}
${k.wear === "band" ? wear(k) : ""}
${k.wear === "band" ? "" : brows(k)}
${k.wear === "shades" ? "" : eye(98, k) + eye(142, k)}
${mouth(k)}
${armsFront(k)}
${k.wear && k.wear !== "band" && k.wear !== "hat" ? wear(k) : ""}
${k.tears ? drop(86, 186, 0.9) + drop(154, 190, 0.75) : ""}
${k.sweat ? drop(184, 124, 0.9) : ""}${k.sweat === 2 ? drop(52, 136, 0.7) + drop(196, 152, 0.55) : ""}
${
  k.flame
    ? `<g transform="translate(120 109)"><g class="cinder-flame"><g transform="scale(${k.flame})">
<path d="${FLAME}" fill="#ff6a1a"/><path d="${FLAME}" transform="translate(1 0) scale(.68)" fill="#ffb020"/><path d="${FLAME}" transform="translate(1 0) scale(.38)" fill="#fff1a8"/></g></g></g>`
    : `<circle cx="120" cy="106" r="5" fill="#8a2b16"/>`
}
${k.wear === "hat" ? wear(k) : ""}
${k.smoke ? `<path class="cinder-smoke" d="M120 98 c-12 -14 12 -22 0 -38 c-9 -12 9 -20 2 -34" fill="none" stroke="#a79fb3" stroke-width="5" stroke-linecap="round" opacity=".75"/>` : ""}
${k.sparks ? `<g fill="#ffc94d"><circle cx="58" cy="60" r="3.500"/><circle cx="186" cy="48" r="3"/><circle cx="74" cy="26" r="2.500"/><circle cx="170" cy="86" r="2.500"/><circle cx="46" cy="98" r="2"/></g>` : ""}
${
  k.ice
    ? `<rect x="34" y="34" width="172" height="210" rx="26" fill="url(#ci)" stroke="#d9f3ff" stroke-width="3"/>
<path d="M54 62 L84 48 M52 84 L64 78" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".75"/>
<path d="M176 222 l14 -8 M150 232 l34 -4" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".45"/>
<g stroke="#fff" stroke-width="2.500" stroke-linecap="round" opacity=".9"><path d="M212 26 v16 M204 34 h16 M206.500 28.500 l11 11 M217.500 28.500 l-11 11"/><path d="M24 122 v12 M18 128 h12"/></g>`
    : ""
}`;
}

/** The inside of the drawing for a mood. `variant` picks one of the mood's looks (any number: it wraps around). */
export const cinderInner = (mood: Mood, variant = 0): string => drawCinder(LOOKS[mood][Math.abs(Math.floor(variant)) % LOOKS[mood].length]);

/** The app icon: Cinder on the dark backdrop. */
export function iconSvg(size = 512): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="${size}" height="${size}">
<defs><radialGradient id="bg" cx=".5" cy=".4" r=".75"><stop offset="0" stop-color="#2e2636"/><stop offset="1" stop-color="#1a1720"/></radialGradient></defs>
<rect width="400" height="400" fill="url(#bg)"/>
<g transform="translate(26 34) scale(1.450)">${cinderInner("hopeful")}</g></svg>`;
}
