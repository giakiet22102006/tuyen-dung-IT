// src/services/ai/safeFetch.js
const dns = require("dns");
const net = require("net");

/**
 * Kiểm tra IP (IPv4 / IPv6 / IPv4-mapped IPv6) có thuộc dải nội bộ, loopback, link-local,
 * CGNAT, multicast hay cloud metadata không — dùng để chống SSRF kể cả qua DNS rebinding / redirect.
 */
function isPrivateOrReservedIp(ip) {
  if (!ip || typeof ip !== "string") return true;
  let addr = ip.trim().toLowerCase().replace(/^\[|\]$/g, "");

  // Chuyển IPv4-mapped IPv6 (vd ::ffff:127.0.0.1 hoặc ::ffff:7f00:1) về IPv4
  if (addr.startsWith("::ffff:")) {
    const mapped = addr.slice(7);
    if (net.isIPv4(mapped)) {
      addr = mapped;
    } else if (/^[0-9a-f]{1,4}:[0-9a-f]{1,4}$/.test(mapped)) {
      const [hi, lo] = mapped.split(":").map((h) => parseInt(h, 16));
      addr = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
    }
  }

  if (net.isIPv4(addr)) {
    const parts = addr.split(".").map(Number);
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8 (RFC 1918)
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
    if (a === 127) return true; // 127.0.0.0/8 (Loopback)
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 (Link-local & Cloud Metadata)
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 192 && b === 0 && (parts[2] === 0 || parts[2] === 2)) return true;
    if (a === 198 && (b === 18 || b === 19)) return true; // Benchmark
    if (a >= 224) return true; // Multicast & Reserved
    return false;
  }

  if (net.isIPv6(addr)) {
    if (addr === "::" || addr === "::1") return true; // Unspecified / Loopback
    if (addr.startsWith("fc") || addr.startsWith("fd")) return true; // fc00::/7 ULA
    if (/^fe[89ab]/.test(addr)) return true; // fe80::/10 Link-local
    if (addr.startsWith("ff")) return true; // Multicast
    if (addr.startsWith("64:ff9b:")) return true; // NAT64
    return false;
  }

  return true;
}

function isSafeExternalUrl(urlStr) {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (
      !host ||
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host === "metadata.google.internal" ||
      host === "metadata"
    ) {
      return false;
    }
    if (net.isIP(host)) {
      return !isPrivateOrReservedIp(host);
    }
    // Chặn IP viết dạng số thập phân / bát phân / hex (vd http://2130706433 hoặc http://0x7f000001)
    if (/^(0x[0-9a-f]+|0[0-7]+|\d+)$/i.test(host)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Kiểm tra sâu SSRF bằng phân giải DNS thực tế (dns.promises.lookup all:true)
 * để đảm bảo mọi địa chỉ IP được phân giải đều là IP public hợp lệ.
 */
async function resolveAndVerifySafeExternalUrl(urlStr) {
  if (!isSafeExternalUrl(urlStr)) return false;
  try {
    const parsed = new URL(urlStr);
    const host = parsed.hostname.replace(/^\[|\]$/g, "");
    if (net.isIP(host)) {
      return !isPrivateOrReservedIp(host);
    }
    const records = await dns.promises.lookup(host, { all: true });
    if (!records || records.length === 0) return false;
    return records.every((rec) => !isPrivateOrReservedIp(rec.address));
  } catch {
    return false;
  }
}

/**
 * Fetch an toàn chống SSRF Redirect: tự kiểm tra DNS & IP cho từng bước chuyển hướng 3xx (tối đa 3 hop)
 */
async function safeExternalFetch(startUrl, { timeoutMs = 4000, headers = {}, maxRedirects = 3 } = {}) {
  let currentUrl = startUrl;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const ok = await resolveAndVerifySafeExternalUrl(currentUrl);
    if (!ok) {
      throw new Error("URL bị chặn bởi chính sách chống SSRF (địa chỉ nội bộ hoặc không hợp lệ).");
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    let res;
    try {
      res = await fetch(currentUrl, {
        signal: controller.signal,
        redirect: "manual",
        headers,
      });
    } finally {
      clearTimeout(timeout);
    }

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location) return res;
      currentUrl = new URL(location, currentUrl).href;
      continue;
    }

    return res;
  }
  throw new Error("Quá số lần chuyển hướng (redirect) cho phép.");
}

module.exports = {
  isPrivateOrReservedIp,
  isSafeExternalUrl,
  resolveAndVerifySafeExternalUrl,
  safeExternalFetch,
};
