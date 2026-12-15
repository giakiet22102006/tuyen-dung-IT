// tests/pwa_navigation.test.js
const fs = require("fs");
const path = require("path");
const request = require("supertest");
const mongoose = require("mongoose");
const app = require("../src/app");

describe("PWA Native Splash, Service Worker & MPA Navigation Assets", () => {
  beforeAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close();
    }
  });

  test("GET /manifest.webmanifest returns valid PWA manifest without DB connection", async () => {
    const res = await request(app).get("/manifest.webmanifest");

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("application/manifest+json");

    const manifest = JSON.parse(res.text);
    expect(manifest.display).toBe("standalone");
    expect(manifest.theme_color).toBe("#000071");
    expect(manifest.background_color).toBe("#000071");
    expect(manifest.start_url).toBe("/?source=pwa");

    const sizes = manifest.icons.map((icon) => `${icon.sizes}:${icon.purpose}`);
    expect(sizes).toContain("192x192:any");
    expect(sizes).toContain("512x512:any");
    expect(sizes).toContain("512x512:maskable");
  });

  test("GET /sw.js returns no-cache Service Worker without DB connection", async () => {
    const res = await request(app).get("/sw.js");

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/javascript/);
    expect(res.headers["cache-control"]).toContain("no-cache");
    expect(res.headers["service-worker-allowed"]).toBe("/");
    expect(res.text).toContain("vnitjobs-shell-v1");
    expect(res.text).toContain("/offline.html");
  });

  test("GET /offline.html returns CSP-safe HTML without inline scripts", async () => {
    const res = await request(app).get("/offline.html");

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/html");
    expect(res.text).toContain("VN.<span>IT</span>Jobs");
    expect(res.text).not.toMatch(/<script\b/i);
  });

  test("PWA icons and pwa-navigation.js are served as static assets", async () => {
    const iconPaths = [
      "/assets/images/pwa-icon-192.png",
      "/assets/images/pwa-icon-512.png",
      "/assets/images/pwa-icon-maskable-512.png",
    ];

    for (const iconPath of iconPaths) {
      const res = await request(app).get(iconPath);
      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toContain("image/png");
      expect(res.body.length).toBeGreaterThan(500);
    }

    const jsRes = await request(app).get("/assets/js/pwa-navigation.js");
    expect(jsRes.status).toBe(200);
    expect(jsRes.headers["content-type"]).toMatch(/javascript/);
    expect(jsRes.text).toContain("itjNavProgress");
  });

  test("CSP headers explicitly allow self manifest-src and worker-src", async () => {
    const res = await request(app).get("/healthz");
    const csp = res.headers["content-security-policy"] || "";

    expect(csp).toContain("manifest-src 'self'");
    expect(csp).toContain("worker-src 'self'");
  });

  test("Compiled tailwind.css includes cross-document view transitions and progress bar styles", () => {
    const cssPath = path.join(__dirname, "../public/assets/css/tailwind.css");
    const css = fs.readFileSync(cssPath, "utf8");

    expect(css).toContain("@view-transition");
    expect(css).toContain("navigation:auto");
    expect(css).toContain("prefers-reduced-motion:reduce");
    expect(css).toContain("view-transition-name:site-header");
    expect(css).toContain("#itj-nav-progress");
  });
});
