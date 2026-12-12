const { execFileSync } = require("child_process");
const path = require("path");
const {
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
} = require("../src/scripts/vnitjobs-show");

const SCRIPT_PATH = path.resolve(__dirname, "../src/scripts/vnitjobs-show.js");
const stripAnsi = (str) => str.replace(/\x1b\[[0-9;]*m/g, "");

describe("vnitjobs-show terminal engine", () => {
  test("detectTrueColor detects Windows Terminal, VS Code, COLORTERM, and fallback", () => {
    expect(detectTrueColor({ WT_SESSION: "guid-123" })).toBe(true);
    expect(detectTrueColor({ COLORTERM: "truecolor" })).toBe(true);
    expect(detectTrueColor({ TERM_PROGRAM: "vscode" })).toBe(true);
    expect(
      detectTrueColor({ TERM_PROGRAM: "Apple_Terminal", TERM_PROGRAM_VERSION: "460" })
    ).toBe(true);
    expect(detectTrueColor({})).toBe(false);
  });

  test("plainBanner renders full ASCII logo on wide screens and compact fallback on narrow screens", () => {
    const wide = plainBanner(100, true);
    expect(stripAnsi(wide)).toContain("██╗   ██╗");
    expect(stripAnsi(wide)).toContain("KẾT NỐI DEV VIỆT");
    expect(wide).toContain("\x1b[38;2;");

    const narrow256 = plainBanner(40, false);
    expect(narrow256).toContain("VN.ITJOBS");
    expect(narrow256).toContain("\x1b[38;5;");
  });

  test("resolveEffectIndex matches accented/unaccented Vietnamese, English aliases, and auto", () => {
    expect(resolveEffectIndex("lua")).toBe(4);
    expect(resolveEffectIndex("lửa")).toBe(4);
    expect(resolveEffectIndex("matrix")).toBe(1);
    expect(resolveEffectIndex("cuc quang")).toBe(5);
    expect(resolveEffectIndex("cực quang")).toBe(5);
    expect(resolveEffectIndex("phao hoa")).toBe(7);
    expect(resolveEffectIndex("auto")).toBe(AUTO_MENU_INDEX);
    expect(resolveEffectIndex("tự động")).toBe(AUTO_MENU_INDEX);
    expect(resolveEffectIndex("khong-ton-tai")).toBe(-1);
    expect(resolveEffectIndex("")).toBe(-1);
  });

  test("all effects, intro, auto mode, and menu render cleanly across screen sizes", () => {
    const sizes = [
      [80, 24],
      [120, 32],
      [24, 10],
    ];

    for (const [w, h] of sizes) {
      const introScreen = new Screen(w, h);
      drawIntro(introScreen, 1.4);
      expect(toLines(introScreen, true)).toHaveLength(h);

      for (let i = 0; i < EFFECT_META.length; i++) {
        const s = new Screen(w, h);
        drawEffect(s, i, 2.5);
        drawMenuOverlay(s, i, 2.5);
        const lines = toLines(s, i % 2 === 0);
        expect(lines).toHaveLength(h);
        expect(lines.every((l) => typeof l === "string" && l.length > 0)).toBe(true);
      }

      const autoScreen = new Screen(w, h);
      drawEffect(autoScreen, "auto", 15.2);
      expect(toLines(autoScreen, true)).toHaveLength(h);
    }
  });

  test("CLI flags behave safely in non-TTY / CI environments", () => {
    const splashOut = execFileSync(process.execPath, [SCRIPT_PATH, "--splash"], {
      encoding: "utf8",
      env: { ...process.env, CI: "true" },
      timeout: 5000,
    });
    expect(splashOut).toBe("");

    const listOut = execFileSync(process.execPath, [SCRIPT_PATH, "--list"], {
      encoding: "utf8",
      timeout: 5000,
    });
    expect(listOut).toContain("Mạng lưới IT");
    expect(listOut).toContain("npm run vnitjobs");

    const bannerOut = execFileSync(process.execPath, [SCRIPT_PATH, "--banner"], {
      encoding: "utf8",
      timeout: 5000,
    });
    expect(stripAnsi(bannerOut)).toContain("██╗   ██╗");
  });
});
