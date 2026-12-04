// tests/security_headers.test.js
const request = require("supertest");
const app = require("../src/app");

describe("Strict CSP Nonce & Security Headers", () => {
  it("sets per-request CSP nonce without unsafe-inline in script-src", async () => {
    const res1 = await request(app).get("/healthz");
    const res2 = await request(app).get("/healthz");

    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);

    const csp1 = res1.headers["content-security-policy"] || "";
    const csp2 = res2.headers["content-security-policy"] || "";

    const scriptSrc1 = (csp1.match(/script-src\s+([^;]+)/) || [])[1] || "";
    const scriptSrc2 = (csp2.match(/script-src\s+([^;]+)/) || [])[1] || "";

    expect(scriptSrc1).toMatch(/'nonce-[A-Za-z0-9+/=]+'/);
    expect(scriptSrc2).toMatch(/'nonce-[A-Za-z0-9+/=]+'/);
    expect(scriptSrc1).not.toBe(scriptSrc2);
    expect(scriptSrc1).not.toContain("'unsafe-inline'");
    expect(csp1).not.toContain("script-src-attr 'unsafe-inline'");
    expect(csp1).toContain("object-src 'none'");
    expect(csp1).toContain("frame-ancestors 'none'");
  });

  it("sets Permissions-Policy and HSTS preload headers", async () => {
    const res = await request(app).get("/healthz");

    expect(res.headers["permissions-policy"]).toContain("camera=()");
    expect(res.headers["permissions-policy"]).toContain("microphone=()");
    expect(res.headers["strict-transport-security"]).toContain("preload");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-frame-options"]).toBe("DENY");
  });
});
