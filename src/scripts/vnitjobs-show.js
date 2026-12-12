#!/usr/bin/env node
/**
 * VN.ITJobs Terminal Show & Dev Splash Screen
 * Zero-dependency ANSI/Unicode canvas renderer for interactive terminal effects
 * and the `npm run dev` startup banner.
 *
 * Usage:
 *   npm run vnitjobs                  Opening sequence -> IT Skyline scene (`m` menu, `q` quit)
 *   npm run vnitjobs -- <effect>      Launch a specific effect directly (e.g. lua, radar, matrix)
 *   node src/scripts/vnitjobs-show.js --splash   4s dev splash, leaves static banner
 *   node src/scripts/vnitjobs-show.js --banner   Print static neon banner only
 *   node src/scripts/vnitjobs-show.js --list     List available effects
 */

const NIGHT = [7, 11, 25];
const WHITE = [238, 244, 255];
const DIM = [100, 116, 156];
const AMBER = [245, 178, 68];
const EMERALD = [34, 211, 153];
const CYAN = [34, 211, 238];

// Brand-aligned electric blue -> cyan -> indigo -> emerald -> amber loop
const NEON = [
  [0, 136, 255],
  [34, 211, 238],
  [99, 102, 241],
  [16, 185, 129],
  [245, 158, 11],
  [0, 136, 255],
];

const FLAME = [
  NIGHT,
  [48, 12, 18],
  [138, 28, 16],
  [215, 76, 18],
  [248, 154, 34],
  [255, 224, 112],
  WHITE,
];

const SKY_GRADIENT = [
  [6, 10, 26],
  [10, 20, 48],
  [14, 38, 82],
  [12, 62, 118],
  [22, 92, 148],
];

const GLYPHS = "01<>[]{}/\\|=+*-:;#%&@$JSGO";
const SPLASH_SECONDS = 4;
const INTRO_SECONDS = 3.2;
const AUTO_SECONDS = 7;
const FRAME_MS = 60;

/* ───────────────────────── Math & Color Helpers ───────────────────────── */

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

const mix = (a, b, t) => {
  const k = clamp(t);
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ];
};

const samplePalette = (palette, t) => {
  const pos = clamp(t) * (palette.length - 1);
  const idx = Math.min(palette.length - 2, Math.floor(pos));
  return mix(palette[idx], palette[idx + 1], pos - idx);
};

const neon = (p) => {
  const wrapped = ((p % 1) + 1) % 1;
  return samplePalette(NEON, wrapped);
};

// Deterministic hash per (x, y) so star/window/particle rhythms stay stable across frames
const noise = (x, y = 0) =>
  Math.abs(Math.sin(x * 127.1 + y * 311.7) * 43758.5453) % 1;

const step = (v, levels) => Math.round(v * levels) / levels;

const normalizeText = (text) =>
  String(text || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .trim();

/* ───────────────────────── Terminal Color Encoding ───────────────────────── */

function detectTrueColor(env = process.env) {
  if (/truecolor|24bit/i.test(env.COLORTERM || "")) return true;
  if (env.WT_SESSION) return true; // Windows Terminal natively supports 24-bit TrueColor
  if (/iTerm|vscode|WezTerm|ghostty|Hyper/i.test(env.TERM_PROGRAM || "")) {
    return true;
  }
  if (
    env.TERM_PROGRAM === "Apple_Terminal" &&
    Number.parseInt(env.TERM_PROGRAM_VERSION || "0", 10) >= 460
  ) {
    return true;
  }
  return false;
}

const TRUE_COLOR = detectTrueColor();

const cube = (v) => Math.round((v / 255) * 5);

// Quantize channels to multiples of 10 so adjacent gradients share ANSI SGR codes
const soften = ([r, g, b]) => [
  Math.min(255, Math.round(r / 10) * 10),
  Math.min(255, Math.round(g / 10) * 10),
  Math.min(255, Math.round(b / 10) * 10),
];

function paint(layer, rgb, useTrueColor = TRUE_COLOR) {
  const [r, g, b] = rgb;
  if (useTrueColor) {
    return `\x1b[${layer};2;${r};${g};${b}m`;
  }
  const code = 16 + 36 * cube(r) + 6 * cube(g) + cube(b);
  return `\x1b[${layer};5;${code}m`;
}

/* ───────────────────────── 2D Cell Canvas ───────────────────────── */

class Screen {
  constructor(width, height) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.cells = Array.from({ length: this.width * this.height }, () => ({
      ch: " ",
      fg: WHITE,
      bg: NIGHT,
    }));
  }

  put(x, y, ch, fg = WHITE, bg) {
    const rx = Math.round(x);
    const ry = Math.round(y);
    if (rx < 0 || ry < 0 || rx >= this.width || ry >= this.height) return;
    const cell = this.cells[ry * this.width + rx];
    cell.ch = ch;
    cell.fg = fg;
    if (bg) cell.bg = bg;
  }

  at(x, y) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return undefined;
    return this.cells[y * this.width + x];
  }

  text(x, y, str, fg = WHITE, bg) {
    const chars = [...str];
    for (let i = 0; i < chars.length; i++) {
      const color = typeof fg === "function" ? fg(i) : fg;
      this.put(x + i, y, chars[i], color, bg);
    }
  }

  center(y, str, fg = WHITE, bg) {
    const left = Math.floor((this.width - [...str].length) / 2);
    this.text(left, y, str, fg, bg);
  }

  // Half-block shader helper: packs two vertical pixels into one terminal cell using `▀`
  fillPixels(sampleColor) {
    const pxHeight = this.height * 2;
    for (let y = 0; y < this.height; y++) {
      const topY = y * 2;
      const botY = topY + 1;
      for (let x = 0; x < this.width; x++) {
        const top = sampleColor(x, topY, this.width, pxHeight);
        const bot = sampleColor(x, botY, this.width, pxHeight);
        this.put(x, y, "▀", top, bot);
      }
    }
  }

  box(x, y, w, h, title, t) {
    const edge = (i, j) => neon((i + j * 2) / 90 - t * 0.14);
    for (let i = 1; i < w - 1; i++) {
      this.put(x + i, y, "─", edge(i, 0), NIGHT);
      this.put(x + i, y + h - 1, "─", edge(i, h), NIGHT);
    }
    for (let j = 1; j < h - 1; j++) {
      this.put(x, y + j, "│", edge(0, j), NIGHT);
      this.put(x + w - 1, y + j, "│", edge(w, j), NIGHT);
    }
    this.put(x, y, "╭", edge(0, 0), NIGHT);
    this.put(x + w - 1, y, "╮", edge(w, 0), NIGHT);
    this.put(x, y + h - 1, "╰", edge(0, h), NIGHT);
    this.put(x + w - 1, y + h - 1, "╯", edge(w, h), NIGHT);
    if (title) this.text(x + 2, y, ` ${title} `, WHITE, NIGHT);
  }
}

function toLines(screen, useTrueColor = TRUE_COLOR) {
  const lines = new Array(screen.height);
  for (let y = 0; y < screen.height; y++) {
    lines[y] = formatRow(screen, y, useTrueColor);
  }
  return lines;
}

function formatRow(screen, y, useTrueColor) {
  let line = "";
  let lastFg = "";
  let lastBg = "";
  const rowOffset = y * screen.width;
  for (let x = 0; x < screen.width; x++) {
    const { ch, fg, bg } = screen.cells[rowOffset + x];
    const back = paint(48, soften(bg), useTrueColor);
    if (back !== lastBg) {
      line += back;
      lastBg = back;
    }
    if (ch !== " ") {
      const front = paint(38, soften(fg), useTrueColor);
      if (front !== lastFg) {
        line += front;
        lastFg = front;
      }
    }
    line += ch;
  }
  return line;
}

/* ───────────────────────── VN.ITJOBS Banner ───────────────────────── */

const LETTERS = {
  V: [
    "██╗   ██╗",
    "██║   ██║",
    "██║   ██║",
    "╚██╗ ██╔╝",
    " ╚████╔╝ ",
    "  ╚═══╝  ",
  ],
  N: [
    "███╗   ██╗",
    "████╗  ██║",
    "██╔██╗ ██║",
    "██║╚██╗██║",
    "██║ ╚████║",
    "╚═╝  ╚═══╝",
  ],
  ".": ["   ", "   ", "   ", "██╗", "██║", "╚═╝"],
  I: ["██╗", "██║", "██║", "██║", "██║", "╚═╝"],
  T: [
    "████████╗",
    "╚══██╔══╝",
    "   ██║   ",
    "   ██║   ",
    "   ██║   ",
    "   ╚═╝   ",
  ],
  J: [
    "     ██╗",
    "     ██║",
    "     ██║",
    "██   ██║",
    "╚█████╔╝",
    " ╚════╝ ",
  ],
  O: [
    " ██████╗ ",
    "██╔═══██╗",
    "██║   ██║",
    "██║   ██║",
    "╚██████╔╝",
    " ╚═════╝ ",
  ],
  B: [
    "██████╗ ",
    "██╔══██╗",
    "██████╔╝",
    "██╔══██╗",
    "██████╔╝",
    "╚═════╝ ",
  ],
  S: [
    "███████╗",
    "██╔════╝",
    "███████╗",
    "╚════██║",
    "███████║",
    "╚══════╝",
  ],
};

const BRAND_TEXT = "VN.ITJOBS";
const LOGO = Array.from({ length: 6 }, (_, row) =>
  [...BRAND_TEXT].map((c) => LETTERS[c][row]).join("")
);
const LOGO_WIDTH = [...LOGO[0]].length;

function drawLogo(screen, top, t, shown = () => true) {
  if (screen.width < LOGO_WIDTH + 2) {
    screen.center(top + 2, "V N . I T J O B S", (i) =>
      neon(i / 22 - t * 0.25)
    );
    return;
  }
  const left = Math.floor((screen.width - LOGO_WIDTH) / 2);
  const shine = (t * 36) % (LOGO_WIDTH + 28) - 14;
  for (let row = 0; row < LOGO.length; row++) {
    const chars = [...LOGO[row]];
    for (let col = 0; col < chars.length; col++) {
      const ch = chars[col];
      if (ch === " " || !shown(col, row)) continue;
      const base = neon(col / 72 + row / 26 - t * 0.16);
      const glint = Math.max(0, 1 - Math.abs(col - shine) / 6);
      const shaded = ch === "█" ? mix(base, WHITE, glint * 0.65) : mix(base, NIGHT, 0.38);
      screen.put(left + col, top + row, ch, shaded);
    }
  }
}

function plainBanner(columns = 80, useTrueColor = TRUE_COLOR) {
  if (columns < LOGO_WIDTH + 2) {
    return `\n  ${paint(38, CYAN, useTrueColor)}VN.ITJOBS\x1b[0m · Vietnam IT Career Platform\n`;
  }
  const lines = LOGO.map((line, y) => {
    const rendered = [...line]
      .map((ch, x) => {
        if (ch === " ") return ch;
        const color = neon(x / 85 + y / 36);
        const finalColor = ch === "█" ? color : mix(color, NIGHT, 0.42);
        return paint(38, finalColor, useTrueColor) + ch;
      })
      .join("");
    return `  ${rendered}\x1b[0m`;
  });
  const tagline = `  ${paint(38, AMBER, useTrueColor)}⚡ KẾT NỐI DEV VIỆT · NÂNG TẦM SỰ NGHIỆP IT\x1b[0m`;
  return `\n${lines.join("\n")}\n\n${tagline}\n`;
}

/* ───────────────────────── Opening Intro ───────────────────────── */

function drawIntroScramble(screen, top, t, waveX) {
  if (screen.width < LOGO_WIDTH + 2) return;
  const left = Math.floor((screen.width - LOGO_WIDTH) / 2);
  const tick = Math.floor(t * 20);
  for (let r = 0; r < LOGO.length; r++) {
    const chars = [...LOGO[r]];
    for (let c = 0; c < chars.length; c++) {
      const dist = c - waveX;
      if (chars[c] === " " || dist <= 0 || dist > 4) continue;
      const gIdx = Math.floor(noise(c + tick, r) * GLYPHS.length);
      screen.put(left + c, top + r, GLYPHS[gIdx], EMERALD);
    }
  }
}

function drawIntro(screen, t) {
  const { width, height } = screen;
  const top = Math.max(2, Math.floor((height - 9) / 2));
  const progress = clamp(t / (INTRO_SECONDS - 0.6));

  // Subtle background data grid pulsing during boot
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 4) {
      if (Math.sin(t * 4 + x * 0.12 + y * 0.2) > 0.72) {
        screen.put(x, y, "·", mix(NIGHT, CYAN, 0.35));
      }
    }
  }

  // Reveal logo left-to-right with brief glyph unscramble along the wave front
  const waveX = progress * (LOGO_WIDTH + 10);
  drawIntroScramble(screen, top, t, waveX);
  drawLogo(screen, top, t, (c) => c <= waveX);

  const barWidth = Math.min(36, Math.max(14, width - 10));
  const filled = Math.round(barWidth * progress);
  const bar = "█".repeat(filled) + "░".repeat(barWidth - filled);
  screen.center(top + 7, `[${bar}] ${Math.round(progress * 100)}%`, CYAN);
  screen.center(
    height - 1,
    " VN.ITJobs Boot · phím bất kỳ để bỏ qua ",
    DIM
  );
}

/* ───────────────────────── Effect 1: IT Skyline & Network (Main) ───────────────────────── */

function drawSkylineBackdrop(screen, t) {
  const { height } = screen;
  const pxHeight = height * 2;
  const buildingBase = Math.floor(pxHeight * 0.66);

  screen.fillPixels((x, py) => {
    const colBucket = Math.floor(x / 5);
    const towerH = Math.floor(
      (0.12 + noise(colBucket, 7) * 0.24) * pxHeight
    );
    const roofY = pxHeight - towerH;

    if (py >= roofY && py >= buildingBase) {
      const localX = x % 5;
      const localY = py - roofY;
      const isWindow =
        localX > 0 && localX < 4 && localY > 1 && localY % 2 === 0;
      if (isWindow) {
        const blink = noise(colBucket * 13 + localX, localY + Math.floor(t * 0.4));
        if (blink > 0.62) {
          return blink > 0.85 ? AMBER : CYAN;
        }
      }
      return [11, 18, 38];
    }

    const skyT = step(clamp(py / (pxHeight * 0.85)), 24);
    return samplePalette(SKY_GRADIENT, skyT);
  });
}

function drawNetworkPackets(screen, t) {
  const { width, height } = screen;
  const nodes = 10;
  const minY = Math.max(9, Math.floor(height * 0.44));
  const spanY = Math.max(3, Math.floor(height * 0.24));

  for (let i = 0; i < nodes; i++) {
    const nx = Math.floor(((noise(i, 41) * 0.86 + 0.07) * width));
    const ny = Math.floor(minY + noise(i, 43) * spanY);
    const pulse = 0.5 + 0.5 * Math.sin(t * 3.2 + i * 1.4);
    const color = mix(CYAN, WHITE, pulse * 0.6);
    screen.put(nx, ny, pulse > 0.65 ? "◈" : "◇", color);

    // Flying horizontal data packet trails between nodes
    const speed = 14 + (i % 4) * 6;
    const px = Math.floor((noise(i, 47) * width + t * speed) % width);
    screen.put(px, ny, "━", EMERALD);
    screen.put((px - 1 + width) % width, ny, "─", mix(EMERALD, NIGHT, 0.5));
  }

  // Twinkling stars in upper sky
  const starCount = Math.min(35, Math.floor(width * 0.35));
  for (let i = 0; i < starCount; i++) {
    const sx = Math.floor(noise(i, 31) * width);
    const sy = Math.floor(noise(i, 33) * Math.max(3, height * 0.32));
    const twinkle = 0.5 + 0.5 * Math.sin(t * 2.6 + i * 2.1);
    if (twinkle > 0.45) {
      screen.put(sx, sy, twinkle > 0.82 ? "✦" : "·", mix(DIM, WHITE, twinkle));
    }
  }
}

function drawTechSkyline(screen, t) {
  drawSkylineBackdrop(screen, t);
  drawNetworkPackets(screen, t);

  const logoTop = Math.max(1, Math.round(screen.height * 0.08));
  drawLogo(screen, logoTop, t);

  const slogan =
    screen.width >= 44
      ? "KẾT NỐI DEV VIỆT · NÂNG TẦM SỰ NGHIỆP IT"
      : "VN.ITJOBS · DEV VIỆT";
  screen.center(logoTop + 7, slogan, AMBER);
}

/* ───────────────────────── Effect 2: Code Rain (Matrix) ───────────────────────── */

function drawMatrix(screen, t) {
  const { width, height } = screen;
  for (let x = 0; x < width; x++) {
    const speed = 7 + noise(x, 1) * 14;
    const tail = 6 + Math.floor(noise(x, 2) * 12);
    const head = (noise(x, 3) * (height + tail) + t * speed) % (height + tail);

    for (let y = 0; y < height; y++) {
      const dist = head - y;
      if (dist < 0 || dist > tail) continue;
      const gIdx =
        Math.floor(noise(x, y + Math.floor(t * 7)) * GLYPHS.length) %
        GLYPHS.length;
      const ch = GLYPHS[gIdx];
      let fg = mix(EMERALD, NIGHT, dist / tail);
      if (dist < 1) fg = WHITE;
      else if (dist < 3) fg = CYAN;
      screen.put(x, y, ch, fg, NIGHT);
    }
  }
}

/* ───────────────────────── Effect 3: Talent Radar ───────────────────────── */

function drawRadar(screen, t) {
  const { width, height } = screen;
  const cx = width / 2;
  const cy = height / 2;
  const radius = Math.max(4, Math.min(width / 4, height / 2 - 1));
  const sweep = (t * 1.9) % (Math.PI * 2);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = (x - cx) * 0.5;
      const dy = y - cy;
      const d = Math.hypot(dx, dy);
      if (d > radius + 0.5) continue;

      const angle = Math.atan2(dy, dx);
      const behind = (sweep - angle + Math.PI * 4) % (Math.PI * 2);
      const glow = clamp(1 - behind / 1.5);
      const onRing = [1, 0.66, 0.33].some((r) => Math.abs(d - radius * r) < 0.42);
      const onAxis = Math.abs(dx) < 0.45 || Math.abs(dy) < 0.45;

      if (behind < 0.09) {
        screen.put(x, y, "█", WHITE);
      } else if (onRing) {
        screen.put(x, y, "·", mix(EMERALD, WHITE, glow * 0.5));
      } else if (glow > 0.14) {
        screen.put(x, y, glow > 0.55 ? "▒" : "░", mix(NIGHT, EMERALD, glow * 0.85));
      } else if (onAxis) {
        screen.put(x, y, "·", mix(NIGHT, EMERALD, 0.25));
      }
    }
  }

  for (let i = 0; i < 14; i++) {
    const a = noise(i, 11) * Math.PI * 2;
    const dist = radius * (0.2 + noise(i, 13) * 0.72);
    const age = (sweep - a + Math.PI * 4) % (Math.PI * 2);
    if (age < 2.2) {
      const bx = cx + Math.cos(a) * dist * 2;
      const by = cy + Math.sin(a) * dist;
      const color = mix(AMBER, WHITE, clamp(1 - age / 0.8));
      screen.put(bx, by, age < 0.5 ? "◉" : "●", color);
    }
  }
}

/* ───────────────────────── Effect 4: Warp Speed ───────────────────────── */

function drawWarp(screen, t) {
  const { width, height } = screen;
  const cx = width / 2;
  const cy = height / 2;
  const reach = Math.max(width / 2, height);
  const streaks = "─╲│╱";

  for (let i = 0; i < 95; i++) {
    const angle = noise(i, 21) * Math.PI * 2;
    const z = (noise(i, 23) + t * (0.3 + noise(i, 22) * 0.58)) % 1;
    const tone = mix(neon(noise(i, 24)), WHITE, 0.45);
    const streak = streaks[Math.round(angle / (Math.PI / 4)) % 4];

    for (let k = 0; k < 5; k++) {
      const near = z - k * 0.018;
      if (near <= 0.02) continue;
      const r = near ** 2.3 * reach + 1;
      const px = cx + Math.cos(angle) * r * 1.9;
      const py = cy + Math.sin(angle) * r;
      let ch = streak;
      if (k === 0) ch = near > 0.7 ? "●" : "✦";
      const fg = mix(NIGHT, tone, clamp(near * (1 - k * 0.18)));
      screen.put(px, py, ch, fg);
    }
  }
}

/* ───────────────────────── Effect 5: Pixel Fire ───────────────────────── */

function drawFire(screen, t) {
  screen.fillPixels((x, y, width, height) => {
    const up = (height - y) / height;
    const bent =
      x + Math.sin(y * 0.19 + t * 6) * 2.4 + Math.sin(y * 0.07 - t * 3) * 3;
    const reach =
      0.52 +
      0.26 * Math.sin(bent * 0.14 + t * 2.4) +
      0.16 * Math.cos(bent * 0.27 - t * 4.1) +
      0.1 * Math.sin((x / width) * Math.PI);
    const spark = noise(x + Math.floor(t * 14) * 7, y) - 0.5;
    const heat = clamp(((reach - up) / Math.max(0.15, reach)) * 1.45 + spark * 0.16);
    return samplePalette(FLAME, step(heat, 16));
  });
}

/* ───────────────────────── Effect 6: Aurora Borealis ───────────────────────── */

function drawAurora(screen, t) {
  screen.fillPixels((x, y, width, height) => {
    const nx = x / width;
    const ny = y / height;
    const wave1 =
      0.42 +
      0.16 * Math.sin(nx * 6 + t * 0.85) +
      0.08 * Math.cos(nx * 13 - t * 1.2);
    const wave2 =
      0.56 +
      0.14 * Math.cos(nx * 5 - t * 0.7) +
      0.07 * Math.sin(nx * 11 + t * 1.4);

    const band1 = Math.exp(-(((ny - wave1) / 0.14) ** 2));
    const band2 = Math.exp(-(((ny - wave2) / 0.17) ** 2));
    const shimmer = 0.72 + 0.28 * Math.sin(x * 0.45 + t * 3.1);

    const c1 = mix(NIGHT, EMERALD, band1 * shimmer);
    const c2 = mix(c1, [99, 102, 241], band2 * 0.78 * shimmer);
    return mix(c2, CYAN, band1 * band2 * 0.9);
  });
}

/* ───────────────────────── Effect 7: Quantum Tunnel ───────────────────────── */

function drawTunnel(screen, t) {
  const cx = screen.width / 2 + Math.sin(t * 0.9) * screen.width * 0.08;
  const cy = screen.height + Math.cos(t * 0.7) * screen.height * 0.14;

  screen.fillPixels((x, y) => {
    const dx = x - cx;
    const dy = y - cy;
    const d = Math.max(1.2, Math.hypot(dx, dy));
    const depth = 110 / d + t * 3.2;
    const angle = Math.atan2(dy, dx) / (Math.PI * 2);
    const ring = 0.5 + 0.5 * Math.sin(depth * 2.2);
    const spoke = 0.5 + 0.5 * Math.sin((angle * 12 + t * 0.4) * Math.PI * 2);
    const glow = clamp((0.35 + 0.65 * ring * spoke) * clamp(d / 16));
    return mix(NIGHT, neon(depth * 0.08 + angle), glow);
  });
}

/* ───────────────────────── Effect 8: Offer Fireworks ───────────────────────── */

function drawFireworks(screen, t) {
  const { width, height } = screen;
  const burstCount = 5;

  for (let b = 0; b < burstCount; b++) {
    const period = 2.6 + (b % 3) * 0.45;
    const phase = (t + b * 0.73) % period;
    const seed = Math.floor((t + b * 0.73) / period) * 19 + b * 7;
    const bx = (0.16 + noise(seed, 1) * 0.68) * width;
    const by = (0.18 + noise(seed, 2) * 0.42) * height;
    const color = neon(noise(seed, 3));

    if (phase < 0.65) {
      const climb = phase / 0.65;
      const ry = height - 1 - (height - 1 - by) * climb;
      screen.put(bx, ry, "│", AMBER);
      screen.put(bx, ry + 1, "·", DIM);
      continue;
    }

    const age = (phase - 0.65) / (period - 0.65);
    const fade = clamp(1 - age);
    const sparks = 22;
    for (let s = 0; s < sparks; s++) {
      const a = (s / sparks) * Math.PI * 2 + noise(seed, s) * 0.25;
      const spd = 4 + noise(s, seed) * 11;
      const sx = bx + Math.cos(a) * spd * age * 1.9;
      const sy = by + Math.sin(a) * spd * age + age * age * 5.5;
      let ch = "·";
      if (age < 0.25) ch = "✦";
      else if (age < 0.65) ch = "*";
      screen.put(sx, sy, ch, mix(NIGHT, mix(color, WHITE, fade * 0.45), fade));
    }
  }
}

/* ───────────────────────── Effect Registry & Menu ───────────────────────── */

const EFFECT_META = [
  {
    id: "mang",
    label: "Mạng lưới IT (Chính)",
    aliases: ["mang", "skyline", "it", "main", "chinh", "vnitjobs"],
    draw: drawTechSkyline,
  },
  {
    id: "matrix",
    label: "Mưa mã nguồn (Matrix)",
    aliases: ["matrix", "ma", "code", "mua ma"],
    draw: drawMatrix,
  },
  {
    id: "radar",
    label: "Radar tuyển dụng",
    aliases: ["radar", "sonar", "quet"],
    draw: drawRadar,
  },
  {
    id: "sao",
    label: "Du hành tốc độ (Warp)",
    aliases: ["sao", "warp", "star", "vu tru"],
    draw: drawWarp,
  },
  {
    id: "lua",
    label: "Lửa nhiệt huyết",
    aliases: ["lua", "fire", "flame"],
    draw: drawFire,
  },
  {
    id: "cuc quang",
    label: "Cực quang phương Bắc",
    aliases: ["cuc quang", "aurora", "quang"],
    draw: drawAurora,
  },
  {
    id: "ham",
    label: "Đường hầm lượng tử",
    aliases: ["ham", "tunnel", "duong ham"],
    draw: drawTunnel,
  },
  {
    id: "phao hoa",
    label: "Pháo hoa nhận Offer",
    aliases: ["phao hoa", "fireworks", "phao", "offer"],
    draw: drawFireworks,
  },
];

const MENU_ITEMS = [
  ...EFFECT_META.map((item) => item.label),
  "Tự động luân chuyển (Auto)",
  "Thoát (q)",
];

const AUTO_MENU_INDEX = EFFECT_META.length;
const EXIT_MENU_INDEX = EFFECT_META.length + 1;

function resolveEffectIndex(query) {
  const norm = normalizeText(query);
  if (!norm) return -1;
  if (norm === "auto" || norm.includes("tu dong")) return AUTO_MENU_INDEX;

  return EFFECT_META.findIndex((item) => {
    if (normalizeText(item.label).includes(norm)) return true;
    return item.aliases.some((alias) => normalizeText(alias).includes(norm));
  });
}

function drawCaption(screen, y, text) {
  const left = Math.floor((screen.width - [...text].length) / 2);
  screen.text(left, y, text, WHITE, NIGHT);
}

function drawEffect(screen, index, t) {
  const isAuto = index === "auto";
  const current = isAuto
    ? Math.floor(t / AUTO_SECONDS) % EFFECT_META.length
    : index;
  const local = isAuto ? t % AUTO_SECONDS : t;

  EFFECT_META[current].draw(screen, local);

  if (local < 2) {
    drawCaption(screen, 1, `  ${EFFECT_META[current].label}  `);
  }
  if (current === 0 && !isAuto) {
    if (local < 5) {
      drawCaption(screen, screen.height - 1, " m: chọn hiệu ứng   q: thoát ");
    }
    return;
  }
  if (local < 2.8 || !isAuto) {
    drawCaption(
      screen,
      screen.height - 1,
      " m: menu   ←/→: đổi cảnh   q: thoát "
    );
  }
}

function drawMenuOverlay(screen, cursor, t) {
  const boxW = Math.min(screen.width - 4, 38);
  const boxH = Math.min(screen.height - 2, MENU_ITEMS.length + 4);
  if (boxW < 18 || boxH < 6) return;

  const x = Math.floor((screen.width - boxW) / 2);
  const y = Math.floor((screen.height - boxH) / 2);

  for (let row = y + 1; row < y + boxH - 1; row++) {
    for (let col = x + 1; col < x + boxW - 1; col++) {
      screen.put(col, row, " ", WHITE, NIGHT);
    }
  }
  screen.box(x, y, boxW, boxH, "VN.ITJOBS EFFECTS", t);

  const visibleCount = boxH - 4;
  const startIdx = Math.max(0, Math.min(cursor - visibleCount + 1, MENU_ITEMS.length - visibleCount));
  for (let i = 0; i < visibleCount && startIdx + i < MENU_ITEMS.length; i++) {
    const idx = startIdx + i;
    const selected = idx === cursor;
    const prefix = selected ? "▸ " : "  ";
    const text = (prefix + MENU_ITEMS[idx]).slice(0, boxW - 4);
    const fg = selected ? AMBER : WHITE;
    screen.text(x + 2, y + 2 + i, text, fg, NIGHT);
  }
}

/* ───────────────────────── Frame Flusher & Modes ───────────────────────── */

function flushDiff(out, screen, drawn) {
  let frame = "";
  const nextLines = toLines(screen);
  for (let y = 0; y < nextLines.length; y++) {
    if (nextLines[y] !== drawn[y]) {
      frame += `\x1b[${y + 1};1H${nextLines[y]}`;
      drawn[y] = nextLines[y];
    }
  }
  if (frame) {
    // Synchronized Output (\x1b[?2026h..l) makes modern terminals paint atomically without flicker
    out.write(`\x1b[?2026h${frame}\x1b[?2026l`);
  }
}

function runSplash() {
  const out = process.stdout;
  if (!out.isTTY || process.env.CI) return;

  const keys = process.stdin;
  const started = performance.now();
  let drawn = [];
  let timer = null;
  let exited = false;

  const leave = (code) => {
    if (exited) return;
    exited = true;
    if (timer) clearInterval(timer);
    if (keys.isTTY) {
      keys.setRawMode(false);
      keys.pause();
    }
    out.write("\x1b[0m\x1b[?25h\x1b[?1049l");
    if (code === 0) console.log(plainBanner(out.columns));
    process.exit(code);
  };

  process.on("SIGINT", () => leave(130));
  process.on("SIGTERM", () => leave(0));
  process.on("uncaughtException", () => leave(0));
  out.on("resize", () => {
    drawn = [];
    out.write("\x1b[2J");
  });

  out.write("\x1b[?1049h\x1b[?25l\x1b[2J");
  if (keys.isTTY) {
    keys.setRawMode(true);
    keys.resume();
    keys.on("data", (buf) => leave(buf.toString() === "\x03" ? 130 : 0));
  }

  timer = setInterval(() => {
    const t = (performance.now() - started) / 1000;
    if (t >= SPLASH_SECONDS) return leave(0);
    if (out.writableNeedDrain) return;

    const screen = new Screen(out.columns || 80, out.rows || 24);
    drawTechSkyline(screen, t);
    drawCaption(
      screen,
      screen.height - 1,
      " Đang khởi động VN.ITJobs... phím bất kỳ để bỏ qua "
    );
    flushDiff(out, screen, drawn);
  }, FRAME_MS);
}

function handleInteractiveKey(key, state, actions) {
  if (key === "\x03" || key === "q" || key === "Q") return actions.quit();

  if (state.scene === "intro") {
    state.scene = 0;
    state.since = performance.now();
    return;
  }

  if (key === "m" || key === "M") {
    state.menuOpen = !state.menuOpen;
    return;
  }

  if (state.menuOpen) {
    handleMenuKey(key, state, actions);
    return;
  }

  if (key === "\x1b[C" || key === "l") {
    const cur = typeof state.scene === "number" ? state.scene : 0;
    state.scene = (cur + 1) % EFFECT_META.length;
    state.since = performance.now();
  } else if (key === "\x1b[D" || key === "h") {
    const cur = typeof state.scene === "number" ? state.scene : 0;
    state.scene = (cur - 1 + EFFECT_META.length) % EFFECT_META.length;
    state.since = performance.now();
  }
}

function handleMenuKey(key, state, actions) {
  if (key === "\x1b") {
    state.menuOpen = false;
    return;
  }
  if (key === "\x1b[A" || key === "k") {
    state.cursor = (state.cursor - 1 + MENU_ITEMS.length) % MENU_ITEMS.length;
    return;
  }
  if (key === "\x1b[B" || key === "j") {
    state.cursor = (state.cursor + 1) % MENU_ITEMS.length;
    return;
  }
  if (key !== "\r" && key !== "\n") return;

  if (state.cursor === EXIT_MENU_INDEX) return actions.quit();
  state.scene = state.cursor === AUTO_MENU_INDEX ? "auto" : state.cursor;
  state.since = performance.now();
  state.menuOpen = false;
}

function runInteractive(arg) {
  const out = process.stdout;
  const keys = process.stdin;
  if (!out.isTTY || !keys.isTTY) {
    console.log(plainBanner(80));
    console.log("Hãy chạy trong cửa sổ terminal tương tác: npm run vnitjobs");
    return;
  }

  const wanted = resolveEffectIndex(arg);
  let initialScene = "intro";
  if (wanted === AUTO_MENU_INDEX) initialScene = "auto";
  else if (wanted >= 0) initialScene = wanted;

  const state = {
    scene: initialScene,
    since: performance.now(),
    menuOpen: false,
    cursor: wanted >= 0 ? wanted : 0,
  };

  let drawn = [];
  let timer = null;
  let exited = false;

  const quit = () => {
    if (exited) return;
    exited = true;
    if (timer) clearInterval(timer);
    if (keys.isTTY) {
      keys.setRawMode(false);
      keys.pause();
    }
    out.write("\x1b[0m\x1b[?25h\x1b[?1049l");
    process.exit(0);
  };

  process.on("SIGINT", quit);
  process.on("SIGTERM", quit);
  out.on("resize", () => {
    drawn = [];
    out.write("\x1b[2J");
  });

  out.write("\x1b[?1049h\x1b[?25l\x1b[2J");
  keys.setRawMode(true);
  keys.resume();
  keys.on("data", (buf) => handleInteractiveKey(buf.toString(), state, { quit }));

  timer = setInterval(() => {
    if (out.writableNeedDrain) return;
    const t = (performance.now() - state.since) / 1000;
    if (state.scene === "intro" && t >= INTRO_SECONDS) {
      state.scene = 0;
      state.since = performance.now();
    }

    const screen = new Screen(out.columns || 80, out.rows || 24);
    if (state.scene === "intro") {
      drawIntro(screen, t);
    } else {
      drawEffect(screen, state.scene, t);
    }
    if (state.menuOpen) {
      drawMenuOverlay(screen, state.cursor, performance.now() / 1000);
    }
    flushDiff(out, screen, drawn);
  }, FRAME_MS);
}

function printList() {
  console.log("\nVN.ITJobs Terminal Show — Danh sách hiệu ứng:\n");
  EFFECT_META.forEach((item, i) => {
    console.log(`  ${i + 1}. ${item.id.padEnd(11)} — ${item.label}`);
  });
  console.log("  9. auto        — Tự động luân chuyển tất cả hiệu ứng");
  console.log("\nCách chạy:");
  console.log("  npm run vnitjobs               (mở màn chào + cảnh chính)");
  console.log("  npm run vnitjobs -- lua        (mở thẳng 1 hiệu ứng)");
  console.log("  Phím điều khiển: m = menu, ←/→ = đổi cảnh, q = thoát\n");
}

function main() {
  const arg = process.argv.slice(2).join(" ").trim();
  if (arg === "--splash") return runSplash();
  if (arg === "--banner") {
    console.log(plainBanner(process.stdout.columns || 80));
    return;
  }
  if (arg === "--list" || arg === "-h" || arg === "--help") {
    printList();
    return;
  }
  runInteractive(arg);
}

if (require.main === module) {
  main();
}

module.exports = {
  Screen,
  EFFECT_META,
  AUTO_MENU_INDEX,
  detectTrueColor,
  plainBanner,
  resolveEffectIndex,
  toLines,
  drawIntro,
  drawEffect,
  drawMenuOverlay,
};
