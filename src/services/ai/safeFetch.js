// src/services/ai/safeFetch.js
const dns = require("dns");
const http = require("http");
const https = require("https");
const net = require("net");

const MAX_RESPONSE_BYTES = 2 * 1024 * 1024; // 2 MB strict cap to prevent OOM DoS

const PRIVATE_IPV4_RANGES = [
  (a) => a === 0 || a === 10 || a === 127 || a >= 224,
  (a, b) => a === 100 && b >= 64 && b <= 127, // 100.64.0.0/10 (CGNAT)
  (a, b) => a === 169 && b === 254, // 169.254.0.0/16 (Link-local & Cloud Metadata)
  (a, b) => a === 172 && b >= 16 && b <= 31, // 172.16.0.0/12
  (a, b) => a === 192 && b === 168, // 192.168.0.0/16
  (a, b, c) => a === 192 && b === 0 && (c === 0 || c === 2),
  (a, b) => a === 198 && (b === 18 || b === 19), // Benchmark
];

function isPrivateOrReservedIpv4(addr) {
  if (!net.isIPv4(addr)) return true;
  const [a, b, c] = addr.split(".").map(Number);
  return PRIVATE_IPV4_RANGES.some((check) => check(a, b, c));
}

/**
 * Phân tích địa chỉ IPv6 (kể cả dạng rút gọn `::` và đuôi IPv4 nhúng như `::127.0.0.1`, `::ffff:127.0.0.1`)
 * thành mảng 8 hextet số nguyên 16-bit [0..65535]. Trả về null nếu không hợp lệ.
 */
function parseIpv6ToHextets(addr) {
  if (!net.isIPv6(addr)) return null;
  let normalized = addr;

  const lastColon = normalized.lastIndexOf(":");
  const tail = lastColon !== -1 ? normalized.slice(lastColon + 1) : "";
  if (tail.includes(".")) {
    if (!net.isIPv4(tail)) return null;
    const octets = tail.split(".").map(Number);
    const hi = ((octets[0] << 8) | octets[1]).toString(16);
    const lo = ((octets[2] << 8) | octets[3]).toString(16);
    normalized = `${normalized.slice(0, lastColon)}:${hi}:${lo}`;
  }

  const halves = normalized.split("::");
  if (halves.length > 2) return null;

  let groups;
  if (halves.length === 2) {
    const left = halves[0] ? halves[0].split(":") : [];
    const right = halves[1] ? halves[1].split(":") : [];
    const missing = 8 - (left.length + right.length);
    if (missing < 1) return null;
    groups = [...left, ...Array(missing).fill("0"), ...right];
  } else {
    groups = normalized.split(":");
    if (groups.length !== 8) return null;
  }

  const hextets = new Array(8);
  for (let i = 0; i < 8; i++) {
    if (!/^[0-9a-f]{1,4}$/i.test(groups[i])) return null;
    hextets[i] = parseInt(groups[i], 16);
  }
  return hextets;
}

function isAllZeroHextets(hextets, count) {
  for (let i = 0; i < count; i++) {
    if (hextets[i] !== 0) return false;
  }
  return true;
}

function isIpv4MappedPrefix(h) {
  return isAllZeroHextets(h, 5) && h[5] === 0xffff;
}

function extractMappedIpv4(h) {
  return `${(h[6] >> 8) & 0xff}.${h[6] & 0xff}.${(h[7] >> 8) & 0xff}.${h[7] & 0xff}`;
}

function isNat64OrDiscardPrefix(h) {
  // 64:ff9b::/96 (NAT64 well-known) & 64:ff9b:1::/48 (NAT64 local-use)
  if (h[0] === 0x0064 && h[1] === 0xff9b) {
    if (h[2] === 0x0001) return true;
    if (h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0) return true;
  }
  // 100::/64 (Discard-only)
  return h[0] === 0x0100 && h[1] === 0 && h[2] === 0 && h[3] === 0;
}

function isReservedIpv6Range(h) {
  // ::/96 (IPv4-compatible, bao gồm ::/128 và ::1/128)
  if (isAllZeroHextets(h, 6)) return true;
  // ::ffff:0:0/96 (IPv4-mapped IPv6 -> kiểm tra tiếp theo luật IPv4 nội bộ)
  if (isIpv4MappedPrefix(h)) return isPrivateOrReservedIpv4(extractMappedIpv4(h));
  if (isNat64OrDiscardPrefix(h)) return true;
  // 2001::/32 (Teredo) & 2001:db8::/32 (Documentation)
  if (h[0] === 0x2001 && (h[1] === 0x0000 || h[1] === 0x0db8)) return true;
  // 2002::/16 (6to4)
  if (h[0] === 0x2002) return true;
  // fc00::/7 (ULA), fe80::/10 (Link-local), ff00::/8 (Multicast)
  return (h[0] & 0xfe00) === 0xfc00 || (h[0] & 0xffc0) === 0xfe80 || (h[0] & 0xff00) === 0xff00;
}

/**
 * Kiểm tra IP (IPv4 / IPv6 / IPv4-mapped & transition IPv6) có thuộc dải nội bộ, loopback, link-local,
 * CGNAT, NAT64, Teredo, 6to4, multicast hay cloud metadata không — chống SSRF kể cả qua DNS rebinding / redirect.
 */
function isPrivateOrReservedIp(ip) {
  if (!ip || typeof ip !== "string") return true;
  const addr = ip.trim().toLowerCase().replace(/^\[|\]$/g, "");

  if (net.isIPv4(addr)) {
    return isPrivateOrReservedIpv4(addr);
  }

  const h = parseIpv6ToHextets(addr);
  return h ? isReservedIpv6Range(h) : true;
}

const BLOCKED_EXACT_HOSTS = new Set(["localhost", "metadata.google.internal", "metadata"]);
const BLOCKED_HOST_SUFFIXES = [".localhost", ".local", ".internal"];

function isBlockedHostname(host) {
  if (!host) return true;
  if (BLOCKED_EXACT_HOSTS.has(host)) return true;
  return BLOCKED_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

function isSafeExternalUrl(urlStr) {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.port && parsed.port !== "80" && parsed.port !== "443") return false;
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (isBlockedHostname(host)) return false;
    if (net.isIP(host)) return !isPrivateOrReservedIp(host);
    // Chặn IP viết dạng số thập phân / bát phân / hex (vd http://2130706433 hoặc http://0x7f000001)
    return !/^(0x[0-9a-f]+|0[0-7]+|\d+)$/i.test(host);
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

function buildPinnedRequestOptions(parsed, pinned, headers) {
  const isHttps = parsed.protocol === "https:";
  const rawHost = parsed.hostname.replace(/^\[|\]$/g, "");
  const requestOptions = {
    protocol: parsed.protocol,
    hostname: parsed.hostname,
    port: parsed.port || (isHttps ? 443 : 80),
    path: `${parsed.pathname}${parsed.search}`,
    method: "GET",
    headers: buildRequestHeaders(headers, parsed.host),
    lookup: createPinnedLookup(pinned),
  };
  if (isHttps && !net.isIP(rawHost)) {
    requestOptions.servername = parsed.hostname;
  }
  return requestOptions;
}

function attachPinnedResponseHandlers(res, { maxBytes, currentUrl, isSettled, finishSuccess, finishError }) {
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
    if (isSettled()) return;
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
  return undefined;
}

/**
 * Thực hiện một hop HTTP/HTTPS với IP đã ghim cứng, giới hạn byte phản hồi (maxBytes) và timeout.
 */
function requestPinnedHop(parsed, pinned, { timeoutMs, headers, maxBytes, currentUrl }) {
  return new Promise((resolve, reject) => {
    const transport = parsed.protocol === "https:" ? https : http;
    const requestOptions = buildPinnedRequestOptions(parsed, pinned, headers);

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
      attachPinnedResponseHandlers(res, {
        maxBytes,
        currentUrl,
        isSettled: () => settled,
        finishSuccess,
        finishError,
      });
    });

    const timeoutMsg = `Yêu cầu tới ${parsed.hostname} quá thời gian chờ (${timeoutMs}ms).`;
    const overallTimer = setTimeout(() => finishError(new Error(timeoutMsg)), timeoutMs);
    req.setTimeout(timeoutMs, () => finishError(new Error(timeoutMsg)));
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
