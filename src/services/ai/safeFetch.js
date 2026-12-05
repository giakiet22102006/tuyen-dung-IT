// src/services/ai/safeFetch.js
const dns = require("dns");
const http = require("http");
const https = require("https");
const net = require("net");

const MAX_RESPONSE_BYTES = 2 * 1024 * 1024; // 2 MB strict cap to prevent OOM DoS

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
 * Phân giải DNS một lần duy nhất và xác thực toàn bộ IP trả về đều là IP public.
 * Trả về { parsed, pinned: { address, family } } hoặc null nếu không hợp lệ/nội bộ.
 */
async function resolveSafePinnedTarget(urlStr) {
  if (!isSafeExternalUrl(urlStr)) return null;
  try {
    const parsed = new URL(urlStr);
    const host = parsed.hostname.replace(/^\[|\]$/g, "");
    const ipVersion = net.isIP(host);
    if (ipVersion) {
      if (isPrivateOrReservedIp(host)) return null;
      return { parsed, pinned: { address: host, family: ipVersion } };
    }
    const records = await dns.promises.lookup(host, { all: true });
    if (!Array.isArray(records) || records.length === 0) return null;
    const allPublic = records.every((rec) => rec && rec.address && !isPrivateOrReservedIp(rec.address));
    if (!allPublic) return null;
    const first = records[0];
    const family = first.family || net.isIP(first.address) || 4;
    return { parsed, pinned: { address: first.address, family } };
  } catch {
    return null;
  }
}

/**
 * Kiểm tra sâu SSRF bằng phân giải DNS thực tế (dns.promises.lookup all:true)
 * để đảm bảo mọi địa chỉ IP được phân giải đều là IP public hợp lệ.
 */
async function resolveAndVerifySafeExternalUrl(urlStr) {
  const target = await resolveSafePinnedTarget(urlStr);
  return Boolean(target);
}

/**
 * Custom DNS lookup ghim cứng vào IP đã xác thực (chống DNS Rebinding TOCTOU).
 * Hỗ trợ cả callback đơn (err, address, family) và options.all === true theo API Node 22 net.connect.
 */
function createPinnedLookup(pinned) {
  return (_hostname, options, callback) => {
    const cb = typeof options === "function" ? options : callback;
    const opts = typeof options === "object" && options !== null ? options : {};
    if (opts.all) {
      return process.nextTick(() => cb(null, [{ address: pinned.address, family: pinned.family }]));
    }
    return process.nextTick(() => cb(null, pinned.address, pinned.family));
  };
}

function buildRequestHeaders(headers, hostHeader) {
  const merged = {};
  let hasHost = false;
  if (headers && typeof headers === "object") {
    for (const [k, v] of Object.entries(headers)) {
      if (k.toLowerCase() === "host") hasHost = true;
      merged[k] = v;
    }
  }
  if (!hasHost) {
    merged.Host = hostHeader;
  }
  return merged;
}

function createFetchCompatibleHeaders(rawHeaders) {
  const map = rawHeaders || {};
  return {
    get(name) {
      if (!name) return null;
      const val = map[String(name).toLowerCase()];
      if (val === undefined) return null;
      return Array.isArray(val) ? val.join(", ") : String(val);
    },
  };
}

/**
 * Thực hiện một hop HTTP/HTTPS với IP đã ghim cứng, giới hạn byte phản hồi (maxBytes) và timeout.
 */
function requestPinnedHop(parsed, pinned, { timeoutMs, headers, maxBytes, currentUrl }) {
  return new Promise((resolve, reject) => {
    const isHttps = parsed.protocol === "https:";
    const transport = isHttps ? https : http;
    const rawHost = parsed.hostname.replace(/^\[|\]$/g, "");
    const reqHeaders = buildRequestHeaders(headers, parsed.host);

    const requestOptions = {
      protocol: parsed.protocol,
      hostname: parsed.hostname,
      port: parsed.port || (isHttps ? 443 : 80),
      path: `${parsed.pathname}${parsed.search}`,
      method: "GET",
      headers: reqHeaders,
      lookup: createPinnedLookup(pinned),
    };
    if (isHttps && !net.isIP(rawHost)) {
      requestOptions.servername = parsed.hostname;
    }

    let settled = false;
    let activeRes = null;

    const finishError = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(overallTimer);
      if (activeRes && !activeRes.destroyed) activeRes.destroy();
      if (req && !req.destroyed) req.destroy();
      reject(err);
    };

    const finishSuccess = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(overallTimer);
      resolve(result);
    };

    const req = transport.request(requestOptions, (res) => {
      activeRes = res;
      const status = res.statusCode || 0;
      const responseHeaders = createFetchCompatibleHeaders(res.headers);

      // Redirect 3xx: không đọc body, trả về ngay để caller tự xác thực hop kế tiếp
      if (status >= 300 && status < 400) {
        res.resume();
        return finishSuccess({
          ok: false,
          status,
          headers: responseHeaders,
          text: async () => "",
          url: currentUrl,
        });
      }

      const contentLengthHeader = responseHeaders.get("content-length");
      if (contentLengthHeader !== null) {
        const declaredLength = parseInt(contentLengthHeader, 10);
        if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
          return finishError(
            new Error(`Kích thước phản hồi (${declaredLength} bytes) vượt quá giới hạn cho phép (${maxBytes} bytes).`)
          );
        }
      }

      const chunks = [];
      let totalBytes = 0;

      res.on("data", (chunk) => {
        if (settled) return;
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        totalBytes += buf.length;
        if (totalBytes > maxBytes) {
          return finishError(
            new Error(`Kích thước phản hồi vượt quá giới hạn cho phép (${maxBytes} bytes).`)
          );
        }
        chunks.push(buf);
      });

      res.on("end", () => {
        const bodyString = Buffer.concat(chunks).toString("utf8");
        finishSuccess({
          ok: status >= 200 && status < 300,
          status,
          headers: responseHeaders,
          text: async () => bodyString,
          url: currentUrl,
        });
      });

      res.on("error", (err) => finishError(err));
    });

    const overallTimer = setTimeout(() => {
      finishError(new Error(`Yêu cầu tới ${parsed.hostname} quá thời gian chờ (${timeoutMs}ms).`));
    }, timeoutMs);

    req.setTimeout(timeoutMs, () => {
      finishError(new Error(`Yêu cầu tới ${parsed.hostname} quá thời gian chờ (${timeoutMs}ms).`));
    });

    req.on("error", (err) => finishError(err));
    req.end();
  });
}

/**
 * Fetch an toàn chống SSRF DNS Rebinding & Redirect:
 * - Phân giải DNS 1 lần/hop, kiểm tra mọi IP public, ghim cứng IP vào socket lookup
 * - Giới hạn kích thước phản hồi (mặc định 2 MB) và timeout sạch
 * - Tự theo dõi redirect thủ công (tối đa maxRedirects hop)
 */
async function safeExternalFetch(
  startUrl,
  { timeoutMs = 4000, headers = {}, maxRedirects = 3, maxBytes = MAX_RESPONSE_BYTES } = {}
) {
  let currentUrl = startUrl;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const target = await resolveSafePinnedTarget(currentUrl);
    if (!target) {
      throw new Error("URL bị chặn bởi chính sách chống SSRF (địa chỉ nội bộ hoặc không hợp lệ).");
    }

    const res = await requestPinnedHop(target.parsed, target.pinned, {
      timeoutMs,
      headers,
      maxBytes,
      currentUrl,
    });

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
  MAX_RESPONSE_BYTES,
  isPrivateOrReservedIp,
  isSafeExternalUrl,
  resolveAndVerifySafeExternalUrl,
  safeExternalFetch,
};
