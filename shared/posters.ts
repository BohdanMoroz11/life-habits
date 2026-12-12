import { LOOKS, drawCinder, type Look } from "./cinder.ts";
import { mins, rnd } from "./logic.ts";
import type { Tone } from "./copy.ts";

// The pictures that go with Telegram messages. Each is its own scene, colour and joke, and most have the real
// numbers drawn in (the habit's time, how late it is, what's left of the day), so no two reminders look alike.
// Loud on purpose: the app is a dark room, a chat list is not.
// Only digits and fixed English words are drawn. Habit names are not: the picture font is Latin only.

/** What a picture may show. A cut-down Ctx, so pictures also work when nothing is open. */
export interface PosterCtx {
  at: string;
  clock: string;
  ago: string;
  until: string;
  left: string;
  streak: number;
  freezes: number;
}

export type PosterTone = Tone | "happy" | "frozen" | "ash" | "hello";

interface Poster {
  id: string;
  tone: PosterTone;
  when?: (c: PosterCtx) => boolean;
  draw: (c: PosterCtx) => string;
}

const INK = "#1b1620";
const PAPER = "#fff7ea";
const FLAME = "#ff7a1a";
const GOLD = "#ffd23f";
const RED = "#e5362b";

// ---------- building blocks ----------

const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
const up = (s: string) => s.toUpperCase();

interface TextOpts {
  anchor?: "start" | "middle" | "end";
  rot?: number;
  ls?: number;
  op?: number;
}
const text = (s: string, x: number, y: number, size: number, fill: string, o: TextOpts = {}) =>
  `<text x="${x}" y="${y}" font-family="Bricolage Grotesque" font-weight="800" font-size="${size}" fill="${fill}" text-anchor="${o.anchor ?? "middle"}"${o.ls ? ` letter-spacing="${o.ls}"` : ""}${o.rot ? ` transform="rotate(${o.rot} ${x} ${y})"` : ""}${o.op ? ` opacity="${o.op}"` : ""}>${esc(s)}</text>`;
/** The biggest size at which a string still fits the width. */
const fit = (s: string, width: number, max: number) => Math.min(max, Math.floor(width / (Math.max(1, s.length) * 0.64)));

/** Cinder standing with his feet at (cx, by), `k` times his drawn size. */
const coal = (look: Look, cx: number, by: number, k: number, rot = 0) =>
  `<g transform="translate(${cx - 120 * k} ${by - 240 * k}) scale(${k})${rot ? ` rotate(${rot} 120 170)` : ""}">${drawCinder(look)}</g>`;
const plain = (look: Look): Look => ({ ...look, glow: false });

const flat = (c: string) => `<rect width="800" height="800" fill="${c}"/>`;
const linear = (a: string, b: string) =>
  `<defs><linearGradient id="pl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="800" height="800" fill="url(#pl)"/>`;
const radial = (a: string, b: string, cy = 0.5) =>
  `<defs><radialGradient id="pr" cx=".5" cy="${cy}" r=".7"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></radialGradient></defs><rect width="800" height="800" fill="url(#pr)"/>`;
function rays(a: string, b: string, cx = 400, cy = 440, n = 14): string {
  let d = "";
  for (let i = 0; i < n; i++) {
    const [p, q] = [(i * 2 * Math.PI) / n, ((i + 0.5) * 2 * Math.PI) / n];
    d += `M${cx} ${cy} L${(cx + 1200 * Math.cos(p)).toFixed(0)} ${(cy + 1200 * Math.sin(p)).toFixed(0)} L${(cx + 1200 * Math.cos(q)).toFixed(0)} ${(cy + 1200 * Math.sin(q)).toFixed(0)} Z`;
  }
  return flat(a) + `<path d="${d}" fill="${b}"/>`;
}
const stripes = (a: string, b: string, w = 56) =>
  `<defs><pattern id="ps" width="${w * 2}" height="${w * 2}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="${w}" height="${w * 2}" fill="${b}"/></pattern></defs>${flat(a)}<rect width="800" height="800" fill="url(#ps)"/>`;
const dots = (a: string, b: string) =>
  `<defs><pattern id="pd" width="46" height="46" patternUnits="userSpaceOnUse"><circle cx="12" cy="12" r="5" fill="${b}"/><circle cx="35" cy="35" r="5" fill="${b}"/></pattern></defs>${flat(a)}<rect width="800" height="800" fill="url(#pd)"/>`;
const floor = (y: number, c: string) => `<rect y="${y}" width="800" height="${800 - y}" fill="${c}"/>`;

/** Small things scattered over an area, in the same places every time. */
function scatter(n: number, seed: string, draw: (x: number, y: number, i: number, r: number) => string, box = [0, 0, 800, 800]): string {
  let out = "";
  for (let i = 0; i < n; i++) out += draw(box[0] + rnd(`${seed}x${i}`) * (box[2] - box[0]), box[1] + rnd(`${seed}y${i}`) * (box[3] - box[1]), i, rnd(`${seed}r${i}`));
  return out;
}
const stars = (n = 40, maxY = 560) => scatter(n, "star", (x, y, _i, r) => `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${(1.5 + r * 3).toFixed(1)}" fill="#fff" opacity="${(0.4 + r * 0.6).toFixed(2)}"/>`, [0, 0, 800, maxY]);
const moon = (x: number, y: number, r: number) =>
  `<circle cx="${x}" cy="${y}" r="${r * 1.7}" fill="#f6e9b8" opacity=".08"/><circle cx="${x}" cy="${y}" r="${r}" fill="#f6e9b8"/><circle cx="${x - r * 0.3}" cy="${y - r * 0.2}" r="${r * 0.18}" fill="#e2d294"/><circle cx="${x + r * 0.25}" cy="${y + r * 0.35}" r="${r * 0.12}" fill="#e2d294"/><circle cx="${x + r * 0.35}" cy="${y - r * 0.4}" r="${r * 0.09}" fill="#e2d294"/>`;
const confetti = () => {
  const c = ["#ffd23f", "#fff7ea", "#2f6bff", "#31d0aa", "#ff8a1f", "#7c4dff"];
  return scatter(70, "conf", (x, y, i, r) => `<rect x="${x.toFixed(0)}" y="${y.toFixed(0)}" width="${(12 + r * 14).toFixed(0)}" height="${(7 + r * 6).toFixed(0)}" rx="2" fill="${c[i % c.length]}" transform="rotate(${(r * 360).toFixed(0)} ${x.toFixed(0)} ${y.toFixed(0)})"/>`);
};
const snow = (n = 46) => scatter(n, "snow", (x, y, _i, r) => `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${(3 + r * 6).toFixed(1)}" fill="#fff" opacity="${(0.5 + r * 0.5).toFixed(2)}"/>`);

/** A clock face showing "HH:MM". */
function clock(cx: number, cy: number, r: number, time: string, face = PAPER, rim = INK): string {
  const m = mins(time);
  const hand = (deg: number, len: number, w: number, c = rim) => {
    const a = (deg * Math.PI) / 180;
    return `<path d="M${cx} ${cy} L${(cx + len * Math.sin(a)).toFixed(1)} ${(cy - len * Math.cos(a)).toFixed(1)}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;
  };
  let ticks = "";
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    const [p, q] = [r * (i % 3 ? 0.86 : 0.78), r * 0.92];
    ticks += `M${(cx + p * Math.sin(a)).toFixed(1)} ${(cy - p * Math.cos(a)).toFixed(1)} L${(cx + q * Math.sin(a)).toFixed(1)} ${(cy - q * Math.cos(a)).toFixed(1)}`;
  }
  return `<circle cx="${cx}" cy="${cy + r * 0.05}" r="${r}" fill="#000" opacity=".18"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="${face}" stroke="${rim}" stroke-width="${r * 0.08}"/>
<path d="${ticks}" stroke="${rim}" stroke-width="${r * 0.045}" stroke-linecap="round"/>
${hand(((m % 720) / 720) * 360, r * 0.5, r * 0.09)}${hand((m % 60) * 6, r * 0.74, r * 0.06)}<circle cx="${cx}" cy="${cy}" r="${r * 0.07}" fill="${RED}"/>`;
}

const cloud = (cx: number, cy: number, k: number, fill: string) =>
  `<g transform="translate(${cx} ${cy}) scale(${k})" fill="${fill}"><circle cx="-70" cy="10" r="46"/><circle cx="-18" cy="-24" r="62"/><circle cx="52" cy="-4" r="52"/><circle cx="100" cy="22" r="34"/><rect x="-100" y="6" width="220" height="50" rx="25"/></g>`;

const snowflake = (cx: number, cy: number, r: number, c: string, w = 8) => {
  let d = "";
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const [x, y] = [Math.sin(a), -Math.cos(a)];
    const [bx, by] = [cx + x * r * 0.62, cy + y * r * 0.62];
    for (const t of [a - 0.7, a + 0.7]) d += `M${bx.toFixed(1)} ${by.toFixed(1)} L${(bx + Math.sin(t) * r * 0.3).toFixed(1)} ${(by - Math.cos(t) * r * 0.3).toFixed(1)}`;
    d += `M${cx} ${cy} L${(cx + x * r).toFixed(1)} ${(cy + y * r).toFixed(1)}`;
  }
  return `<path d="${d}" stroke="${c}" stroke-width="${w}" stroke-linecap="round" fill="none"/>`;
};

/** Text across a tilted band, like barrier tape. */
const tape = (s: string, y: number, rot: number, bg = GOLD, fg = INK) =>
  `<g transform="rotate(${rot} 400 ${y})"><rect x="-200" y="${y - 50}" width="1200" height="100" fill="${bg}"/>${text(`${s}   ${s}   ${s}`, 400, y + 22, 62, fg, { ls: 2 })}</g>`;

// ---------- the pictures ----------

const L = LOOKS;
const POSTERS: Poster[] = [
  // A heads-up before the time.
  {
    id: "s-ticket",
    tone: "soon",
    draw: (c) =>
      rays("#ffb020", "#ff9418") +
      `<g transform="rotate(-6 400 250)"><rect x="130" y="126" width="540" height="250" rx="26" fill="#000" opacity=".18"/><rect x="130" y="110" width="540" height="250" rx="26" fill="${PAPER}"/><circle cx="130" cy="235" r="30" fill="#ff9418"/><circle cx="670" cy="235" r="30" fill="#ff9418"/><path d="M250 122 V348" stroke="${INK}" stroke-width="4" stroke-dasharray="10 12" opacity=".4"/>${text("ADMIT", 192, 222, 26, INK, { op: 0.6 })}${text("ONE", 192, 256, 26, INK, { op: 0.6 })}${text(c.at, 455, 290, 150, INK)}</g>` +
      coal(plain(L.hopeful[1]), 400, 780, 1.6),
  },
  {
    id: "s-peek",
    tone: "soon",
    draw: (c) => flat("#0f8b8d") + text(up(`in ${c.until}`), 400, 230, fit(`in ${c.until}`, 700, 170), PAPER) + text(`${c.at}. be ready.`, 400, 310, 54, "#b6f3ee") + coal(plain({ flame: 1, eyes: "up", mouth: "smile", arms: "none" }), 400, 930, 2.6),
  },
  {
    id: "s-warm",
    tone: "soon",
    draw: (c) => linear("#4a2f8f", "#1d1a24") + floor(690, "#15121c") + text("WARMING UP", 400, 130, 100, GOLD) + text(`for ${c.at}`, 400, 215, 70, PAPER) + coal(L.hopeful[4], 400, 740, 1.9),
  },
  {
    id: "s-note",
    tone: "soon",
    draw: (c) =>
      flat("#f3ead9") +
      `<g transform="rotate(5 470 300)"><rect x="268" y="108" width="420" height="400" fill="#000" opacity=".14"/><rect x="260" y="96" width="420" height="400" fill="${GOLD}"/><rect x="260" y="96" width="420" height="56" fill="#f2be1a"/>${text("TODAY", 470, 226, 46, INK, { op: 0.55, ls: 4 })}${text(c.at, 470, 366, 150, INK)}${text("be there", 470, 444, 48, INK, { op: 0.7 })}</g>` +
      coal(plain({ flame: 1, eyes: "side", mouth: "smile", arms: "point" }), 180, 780, 1.3),
  },

  // At the time.
  {
    id: "n-clock",
    tone: "now",
    draw: (c) => flat(GOLD) + clock(400, 290, 230, c.at) + coal(plain({ flame: 1.05, eyes: "open", mouth: "grin", arms: "point" }), 160, 790, 1.15) + text("IT'S TIME", 545, 715, 86, INK),
  },
  {
    id: "n-go",
    tone: "now",
    draw: () => rays(RED, "#f2501f") + text("GO", 400, 420, 400, PAPER) + coal(plain({ flame: 1.1, eyes: "arc", mouth: "open", arms: "up" }), 400, 810, 1.5),
  },
  {
    id: "n-knock",
    tone: "now",
    draw: (c) =>
      flat("#6d4aff") +
      `<path d="M330 80 H720 A30 30 0 0 1 750 110 V270 A30 30 0 0 1 720 300 H470 L400 370 L420 300 H330 A30 30 0 0 1 300 270 V110 A30 30 0 0 1 330 80 Z" fill="${PAPER}"/>` +
      text("KNOCK", 525, 172, 80, INK) +
      text("KNOCK", 525, 258, 80, INK) +
      coal(L.hopeful[1], 270, 800, 1.9) +
      text(c.at, 610, 690, 104, GOLD),
  },
  {
    id: "n-sign",
    tone: "now",
    draw: (c) =>
      flat("#1f9d55") +
      `<path d="M440 310 V600" stroke="#7a4a21" stroke-width="18" stroke-linecap="round"/><rect x="188" y="88" width="520" height="250" rx="18" fill="#000" opacity=".2"/><rect x="180" y="76" width="520" height="250" rx="18" fill="${PAPER}" stroke="${INK}" stroke-width="8"/>` +
      text("IT'S", 440, 150, 56, INK, { op: 0.65 }) +
      text(c.at, 440, 286, 140, INK) +
      coal(plain({ flame: 1, eyes: "open", mouth: "smile", arms: "wave" }), 300, 790, 1.7),
  },
  {
    id: "n-close",
    tone: "now",
    draw: (c) => flat("#ff8a1f") + coal(plain({ flame: 1, eyes: "big", mouth: "grin", arms: "none", shadow: false }), 400, 690, 4.2) + `<rect y="650" width="800" height="150" fill="${INK}"/>` + text(`${c.at}. YOUR MOVE.`, 400, 752, 72, PAPER),
  },

  // The time has passed.
  {
    id: "l-stamp",
    tone: "late",
    draw: (c) =>
      flat("#f3ead9") +
      coal(plain(L.uneasy[1]), 290, 770, 1.9) +
      `<g transform="rotate(11 540 200)"><rect x="330" y="110" width="430" height="180" rx="18" fill="none" stroke="${RED}" stroke-width="14"/>${text(up(c.ago), 545, 205, fit(c.ago, 380, 100), RED)}${text("LATE", 545, 268, 54, RED, { ls: 8 })}</g>` +
      text("planned", 620, 610, 40, INK, { op: 0.55 }) +
      text(c.at, 620, 710, 110, INK),
  },
  {
    id: "l-night",
    tone: "late",
    draw: (c) => linear("#1b2a5c", "#0b1026") + stars() + moon(630, 150, 72) + floor(660, "#070b1c") + coal({ flame: 0.8, eyes: "side", mouth: "flat", arms: "down" }, 250, 730, 1.6) + text(c.clock, 570, 470, 130, PAPER) + text(`you said ${c.at}`, 570, 545, 50, "#9fb4ff"),
  },
  {
    id: "l-clocks",
    tone: "late",
    draw: (c) =>
      flat("#ff4d8d") + text("PLAN", 215, 90, 56, PAPER) + text("NOW", 585, 90, 56, PAPER) + clock(215, 270, 150, c.at) + clock(585, 270, 150, c.clock) + coal(plain({ flame: 0.8, eyes: "up", mouth: "flat", arms: "hips" }), 400, 810, 1.45),
  },
  {
    id: "l-well",
    tone: "late",
    draw: (c) => flat("#2f6bff") + text("WELL?", 400, 250, 230, PAPER) + text(`it was ${c.at}`, 400, 330, 56, "#cfe0ff") + coal(plain(L.uneasy[1]), 400, 800, 1.75),
  },
  {
    id: "l-tiny",
    tone: "late",
    draw: (c) => flat("#141118") + coal({ flame: 0.7, eyes: "down", mouth: "flat", arms: "down" }, 400, 450, 0.75) + text("still waiting.", 400, 590, 58, PAPER, { op: 0.9 }) + text(c.ago, 400, 665, 58, FLAME),
  },
  {
    id: "l-seen",
    tone: "late",
    draw: (c) =>
      flat("#bfe3ff") +
      `<rect x="240" y="100" width="500" height="150" rx="50" fill="#2f6bff"/><path d="M690 230 Q740 250 752 282 Q700 270 668 246 Z" fill="#2f6bff"/>` +
      text(`see you at ${c.at}`, 490, 196, 58, PAPER) +
      text(`read ${c.at}`, 730, 330, 38, INK, { anchor: "end", op: 0.55 }) +
      text(`it's ${c.clock}`, 590, 620, 76, INK) +
      coal(plain({ flame: 0.7, eyes: "big", mouth: "frown", arms: "down", brows: "worry" }), 270, 790, 1.8),
  },
  {
    id: "l-queue",
    tone: "late",
    draw: (c) =>
      flat("#31b88a") +
      text("NOW SERVING", 400, 120, 60, INK, { ls: 4 }) +
      `<rect x="150" y="160" width="500" height="210" rx="22" fill="${INK}"/>` +
      text(c.at, 400, 320, 170, "#ff5a3c") +
      text(`still. it's ${c.clock}.`, 400, 440, 50, INK) +
      coal(plain(L.uneasy[2]), 400, 800, 1.35),
  },

  // Hours late.
  {
    id: "g-rain",
    tone: "guilt",
    draw: () =>
      linear("#5d7089", "#2f3848") +
      text("IT'S FINE. I'M FINE.", 400, 90, 62, PAPER) +
      scatter(34, "rain", (x, y) => `<path d="M${x.toFixed(0)} ${y.toFixed(0)} l-10 34" stroke="#b9d4ff" stroke-width="5" stroke-linecap="round" opacity=".7"/>`, [190, 300, 630, 700]) +
      `<ellipse cx="400" cy="762" rx="250" ry="24" fill="#22304a" opacity=".8"/>` +
      coal({ flame: 0.3, eyes: "down", mouth: "frown", arms: "down", brows: "worry", glow: false }, 400, 760, 1.7) +
      cloud(400, 240, 1.5, "#dfe6ee"),
  },
  {
    id: "g-missing",
    tone: "guilt",
    draw: (c) =>
      dots("#8c5a3c", "#7c4e33") +
      `<g transform="rotate(-3 400 320)"><rect x="178" y="72" width="460" height="540" fill="#000" opacity=".25"/><rect x="170" y="60" width="460" height="540" fill="${PAPER}"/>${text("MISSING", 400, 160, 96, RED)}<rect x="290" y="190" width="220" height="220" fill="#d9d2c4"/><circle cx="400" cy="270" r="48" fill="#a39c8f"/><path d="M310 410 C310 340 490 340 490 410 Z" fill="#a39c8f"/>${text("YOU", 400, 490, 72, INK)}${text(`last seen before ${c.at}`, 400, 552, 36, INK, { op: 0.7 })}<circle cx="400" cy="60" r="16" fill="${RED}"/></g>` +
      coal(plain({ flame: 0.55, eyes: "left", mouth: "frown", arms: "down", brows: "worry" }), 660, 800, 1.1),
  },
  {
    id: "g-leave",
    tone: "guilt",
    draw: () =>
      linear("#ff7eb3", "#ffb347") +
      `<circle cx="590" cy="470" r="130" fill="#fff3c4" opacity=".85"/>` +
      floor(650, "#3b1f47") +
      text("FINE. I'LL GO.", 400, 170, 96, INK) +
      `<rect x="452" y="640" width="130" height="90" rx="12" fill="#7a4a21" stroke="${INK}" stroke-width="6"/><path d="M490 640 v-22 h54 v22" fill="none" stroke="${INK}" stroke-width="8"/><path d="M452 672 h130" stroke="${INK}" stroke-width="5"/>` +
      coal(plain({ flame: 0.5, eyes: "side", mouth: "pout", arms: "down" }), 320, 730, 1.6),
  },
  {
    id: "g-spot",
    tone: "guilt",
    draw: (c) =>
      flat("#0a090c") +
      `<path d="M345 0 H455 L700 800 H100 Z" fill="${PAPER}" opacity=".13"/><ellipse cx="400" cy="748" rx="290" ry="44" fill="${PAPER}" opacity=".12"/>` +
      text(up(c.ago), 400, 170, fit(c.ago, 620, 150), PAPER) +
      text("and counting", 400, 240, 48, PAPER, { op: 0.7 }) +
      coal(L.sulk[1], 400, 760, 1.7),
  },
  {
    id: "g-calendar",
    tone: "guilt",
    when: (c) => c.streak >= 3,
    draw: (c) => {
      const n = Math.min(c.streak, 13);
      let cells = "";
      for (let i = 0; i <= n; i++) {
        const [x, y] = [128 + (i % 7) * 79, 178 + Math.floor(i / 7) * 82];
        cells +=
          i < n
            ? `<rect x="${x}" y="${y}" width="70" height="70" rx="12" fill="#ffe2b8"/><path transform="translate(${x + 35} ${y + 58}) scale(.52)" d="M0 0 C-34 -4 -42 -44 -15 -68 C-13 -53 -3 -51 -1 -90 C23 -66 41 -41 31 -15 C27 -4 14 0 0 0 Z" fill="${FLAME}"/>`
            : `<rect x="${x}" y="${y}" width="70" height="70" rx="12" fill="none" stroke="${RED}" stroke-width="6" stroke-dasharray="10 8"/>${text("?", x + 35, y + 54, 56, RED)}`;
      }
      return (
        flat("#f3ead9") +
        `<rect x="108" y="72" width="592" height="300" rx="24" fill="#000" opacity=".12"/><rect x="100" y="60" width="592" height="300" rx="24" fill="#fff"/><path d="M100 84 A24 24 0 0 1 124 60 H668 A24 24 0 0 1 692 84 V150 H100 Z" fill="${RED}"/>` +
        text(`${c.streak} DAYS. AND TODAY?`, 396, 126, 50, PAPER) +
        cells +
        coal(plain({ flame: 0.55, eyes: "up", mouth: "wavy", arms: "down", brows: "worry" }), 400, 800, 1.75)
      );
    },
  },
  {
    id: "g-cold",
    tone: "guilt",
    draw: () => linear("#4aa3e8", "#1f6fb5") + snow() + text("BRRR", 400, 220, 210, "#fff", { ls: 12 }) + text("it's cold without you", 400, 300, 50, "#d9f1ff") + coal(plain({ flame: 0.28, eyes: "squint", mouth: "teeth", arms: "crossed", wear: "scarf" }), 400, 780, 1.75),
  },
  {
    id: "g-dark",
    tone: "guilt",
    draw: (c) =>
      flat("#050406") +
      `<circle cx="400" cy="250" r="60" fill="${FLAME}" opacity=".08"/><circle cx="400" cy="250" r="8" fill="${FLAME}"/><ellipse cx="335" cy="410" rx="46" ry="56" fill="${PAPER}"/><ellipse cx="465" cy="410" rx="46" ry="56" fill="${PAPER}"/><circle cx="350" cy="428" r="21" fill="${INK}"/><circle cx="480" cy="428" r="21" fill="${INK}"/>` +
      text("it's dark in here", 400, 620, 56, PAPER, { op: 0.8 }) +
      text(`since ${c.at}`, 400, 690, 46, FLAME),
  },
  {
    id: "g-flop",
    tone: "guilt",
    draw: () =>
      flat("#e0a100") +
      text("I'M OK.", 400, 190, 150, INK) +
      `<ellipse cx="400" cy="612" rx="290" ry="24" fill="#000" opacity=".22"/>` +
      coal(plain({ flame: 0.3, eyes: "shut", mouth: "flat", arms: "limp", shadow: false }), 400, 620, 2.3, 90) +
      text("(i'm not.)", 400, 730, 64, INK, { op: 0.75 }),
  },
  {
    id: "g-stare",
    tone: "guilt",
    draw: () =>
      flat(RED) + coal(plain({ flame: 0.6, eyes: "lid", mouth: "flat", arms: "none", shadow: false }), 400, 650, 4.2) + `<rect y="630" width="800" height="170" fill="${INK}"/>` + text("I SAW YOU PICK UP", 400, 700, 60, PAPER) + text("THE PHONE", 400, 766, 60, GOLD),
  },
  {
    id: "g-puppy",
    tone: "guilt",
    draw: (c) => radial("#7c4dff", "#2a1a66", 0.6) + text("PLEASE?", 400, 190, 150, PAPER) + text(`${c.ago} late`, 400, 270, 54, "#d6c8ff") + coal({ flame: 0.5, eyes: "big", mouth: "o", arms: "down", brows: "worry" }, 400, 790, 1.9),
  },

  // The end of the day is close.
  {
    id: "x-hazard",
    tone: "last",
    draw: (c) =>
      stripes(GOLD, INK) + `<rect x="64" y="64" width="672" height="672" rx="34" fill="${INK}"/>` + text("LAST CALL", 400, 170, 76, GOLD, { ls: 4 }) + text(up(c.left), 400, 350, fit(c.left, 580, 200), PAPER) + coal(L.panic[1], 400, 728, 1.4),
  },
  {
    id: "x-tomb",
    tone: "last",
    when: (c) => c.streak > 0,
    draw: (c) =>
      linear("#4a2f8f", "#191326") +
      stars(26, 420) +
      moon(660, 120, 50) +
      floor(650, "#120e1c") +
      `<path d="M120 670 V330 A160 160 0 0 1 440 330 V670 Z" fill="#9b98a8" stroke="#5d5a69" stroke-width="8"/><path d="M150 670 V335 A130 130 0 0 1 180 250" fill="none" stroke="#fff" stroke-width="6" opacity=".25"/>` +
      text("R.I.P.", 280, 330, 66, INK, { op: 0.8 }) +
      text(`${c.streak}-DAY`, 280, 420, fit(`${c.streak}-DAY`, 270, 70), INK) +
      text("STREAK", 280, 492, 62, INK) +
      text("?", 280, 620, 130, RED) +
      coal({ flame: 0.3, eyes: "down", mouth: "frown", arms: "limp", tears: true }, 610, 750, 1.4),
  },
  {
    id: "x-glass",
    tone: "last",
    draw: (c) =>
      flat("#7a1020") +
      `<g transform="translate(230 400)"><path d="M-110 -230 H110 M-110 230 H110" stroke="${GOLD}" stroke-width="26" stroke-linecap="round"/><path d="M-90 -216 C-90 -80 -14 -50 -14 0 C-14 50 -90 80 -90 216 H90 C90 80 14 50 14 0 C14 -50 90 -80 90 -216 Z" fill="#fff" opacity=".16" stroke="${PAPER}" stroke-width="8"/><path d="M-22 -46 Q0 -30 22 -46 L8 -8 H-8 Z" fill="${GOLD}"/><path d="M0 -8 V150" stroke="${GOLD}" stroke-width="6"/><path d="M-84 210 C-80 130 -30 96 0 96 C30 96 80 130 84 210 Z" fill="${GOLD}"/></g>` +
      text(up(c.left), 575, 300, fit(c.left, 400, 150), PAPER) +
      text("LEFT", 575, 390, 86, GOLD, { ls: 6 }) +
      coal(L.panic[0], 590, 790, 1.15),
  },
  {
    id: "x-ice",
    tone: "last",
    when: (c) => c.freezes > 0 && c.streak > 0,
    draw: (c) =>
      linear("#1f6fb5", "#0d2b4d") +
      text("DON'T MAKE ME", 400, 130, 82, PAPER) +
      text("USE IT", 400, 222, 82, "#bfe9ff") +
      `<rect x="462" y="330" width="250" height="250" rx="36" fill="#bfe9ff" opacity=".92" stroke="#fff" stroke-width="8"/><path d="M490 372 l50 -20 M488 410 l22 -9" stroke="#fff" stroke-width="10" stroke-linecap="round"/>` +
      snowflake(587, 462, 84, "#1f6fb5", 10) +
      text(`${c.freezes} left`, 587, 650, 54, "#bfe9ff") +
      coal({ flame: 0.5, eyes: "side", mouth: "wavy", arms: "down", brows: "worry" }, 240, 770, 1.6),
  },
  {
    id: "x-ash",
    tone: "last",
    when: (c) => c.freezes === 0 && c.streak > 0,
    draw: (c) =>
      flat("#3a3840") +
      text(up(c.left), 400, 220, fit(c.left, 640, 190), PAPER) +
      text("FROM THIS", 400, 320, 86, FLAME) +
      `<path d="M400 500 c-16 -18 16 -30 0 -52 c-12 -16 12 -28 3 -46" fill="none" stroke="#a79fb3" stroke-width="8" stroke-linecap="round" opacity=".7"/><path d="M150 720 C190 600 300 540 400 540 C500 540 610 600 650 720 Z" fill="#77727f"/><path d="M230 720 C260 640 330 600 400 600 C470 600 540 640 570 720 Z" fill="#8d8896"/>` +
      scatter(24, "ash", (x, y, _i, r) => `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${(3 + r * 4).toFixed(0)}" fill="#5c5766"/>`, [230, 620, 570, 710]) +
      `<path d="M340 640 q20 16 40 0 M420 640 q20 16 40 0" fill="none" stroke="${PAPER}" stroke-width="8" stroke-linecap="round"/><circle cx="400" cy="556" r="9" fill="#c2410c"/>`,
  },
  {
    id: "x-flicker",
    tone: "last",
    draw: (c) => radial("#2a1206", "#000", 0.72) + text(up(c.left), 400, 250, fit(c.left, 640, 220), FLAME) + text("then I go out", 400, 330, 52, PAPER, { op: 0.75 }) + coal({ flame: 0.22, eyes: "wide", mouth: "o", arms: "down", brows: "worry" }, 400, 760, 1.5),
  },
  {
    id: "x-tape",
    tone: "last",
    draw: (c) => flat(RED) + coal(plain({ ...L.panic[0], arms: "none", shadow: false }), 400, 640, 3.4) + tape(`LAST CALL   ${up(c.left)}`, 96, 5) + tape(`${up(c.left)}   LAST CALL`, 706, -6),
  },
  {
    id: "x-bed",
    tone: "last",
    draw: (c) =>
      linear("#14204a", "#060914") + stars(46, 500) + moon(650, 330, 46) + text("DON'T GO TO BED", 400, 130, 78, PAPER) + text("ON ME", 400, 216, 78, PAPER) + text(`${c.left} left`, 400, 300, 56, GOLD) + coal(L.worried[1], 400, 780, 1.7),
  },

  // Everything is done.
  {
    id: "h-party",
    tone: "happy",
    draw: () => rays("#ff4d8d", "#ff6fa3") + confetti() + text("DONE", 400, 200, 190, PAPER) + coal(plain(L.happy[2]), 400, 780, 1.9),
  },
  {
    id: "h-shades",
    tone: "happy",
    when: (c) => c.streak > 0,
    draw: (c) => linear("#2f6bff", "#7c4dff") + text(`DAY ${c.streak}`, 400, 200, fit(`DAY ${c.streak}`, 640, 180), GOLD) + text("no big deal", 400, 280, 52, PAPER, { op: 0.85 }) + coal(plain(L.happy[3]), 400, 790, 1.85),
  },
  {
    id: "h-glow",
    tone: "happy",
    draw: () => radial("#ff8a1f", "#3a1c08", 0.55) + text("ALL DONE", 400, 170, 130, PAPER) + coal(L.happy[0], 400, 780, 1.9),
  },
  {
    id: "h-wink",
    tone: "happy",
    draw: () => flat("#31d0aa") + text("SEE?", 400, 210, 210, INK) + text("that wasn't so hard", 400, 290, 50, INK, { op: 0.7 }) + coal(plain(L.happy[1]), 400, 790, 1.8),
  },

  // A freeze was used.
  {
    id: "f-cube",
    tone: "frozen",
    draw: () => linear("#2c4a6b", "#151c2b") + snow(30) + text("FREEZE USED", 400, 130, 92, "#bfe9ff") + coal(L.frozen[0], 400, 780, 2),
  },
  {
    id: "f-close",
    tone: "frozen",
    draw: (c) => flat("#8fd3ff") + text("THAT WAS CLOSE", 400, 120, 78, "#0d2b4d") + text(`${c.freezes} left`, 400, 190, 52, "#0d2b4d", { op: 0.7 }) + coal(plain(L.frozen[1]), 400, 790, 2),
  },

  // A streak ended.
  {
    id: "a-again",
    tone: "ash",
    draw: () => flat("#2b2930") + text("DAY 1. AGAIN.", 400, 140, 100, PAPER) + coal(L.ash[0], 400, 780, 1.9),
  },
  {
    id: "a-over",
    tone: "ash",
    draw: () => linear("#55525c", "#232127") + text("STREAK OVER", 400, 130, 104, PAPER) + text("I've relit. your turn.", 400, 205, 48, FLAME) + coal(L.ash[1], 400, 780, 1.9),
  },

  // After days of silence.
  {
    id: "q-fine",
    tone: "quiet",
    draw: () => flat("#3a3445") + text("FINE.", 400, 230, 220, PAPER, { op: 0.85 }) + coal(L.sulk[0], 400, 790, 1.8),
  },
  {
    id: "q-coal",
    tone: "quiet",
    draw: () => flat("#22202a") + text("STILL A COAL", 400, 130, 88, PAPER, { op: 0.85 }) + coal(L.sulk[2], 600, 790, 1.1) + text("still here", 250, 700, 48, PAPER, { op: 0.5 }),
  },

  {
    id: "e-hi",
    tone: "hello",
    draw: () => rays("#ffb020", "#ff9418") + text("HI. I'M CINDER.", 400, 150, 88, INK) + coal(plain(L.hopeful[1]), 400, 780, 2),
  },
];

/** The pictures that suit a tone. */
export const postersFor = (tone: PosterTone) => POSTERS.filter((p) => p.tone === tone);
export const allPosters = () => POSTERS;

/** One picture as a complete SVG, 800 x 800. */
export const posterSvg = (p: Poster, c: PosterCtx) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800" width="800" height="800">${p.draw(c)}</svg>`;

/** Numbers to draw when a picture is made outside a reminder. */
export const SAMPLE: PosterCtx = { at: "20:00", clock: "21:12", ago: "1h 12m", until: "45 min", left: "1h 48m", streak: 12, freezes: 1 };
