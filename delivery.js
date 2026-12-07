// functions/_middleware.js
// Cloudflare Pages Function Middleware: 静的ファイル 404 / SPA フォールバック時のスマート中継 (Catbox風ハイブリッド404 & パスワード保護ゲート)

import { CHARACTER_WEBP_BASE64 } from "./character_image.js";
import { orderPublicGateways, readGatewayConfig } from "./gateway-config.js";
import { thumbnailR2Key } from "./lifecycle-model.js";
import { DELIVERY_EXT_RE, MIME_TYPES, isAudioExt, isStreamMediaExt, isVideoExt } from "./media-types.js";

let characterWebpBytes = null;
function getCharacterWebpBytes() {
  if (!characterWebpBytes) {
    const binStr = atob(CHARACTER_WEBP_BASE64);
    const len = binStr.length;
    characterWebpBytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      characterWebpBytes[i] = binStr.charCodeAt(i);
    }
  }
  return characterWebpBytes;
}

/**
 * Resolve an R2 custom-domain origin matching the public delivery host's
 * parent domain from `env.R2_PUBLIC_ORIGINS` (`suffix=https://origin,...`).
 * Returns null when no entry matches (e.g. stealth *.pages.dev relays).
 */
export function resolveR2PublicOrigin(env, publicHost) {
  const raw = String(env?.R2_PUBLIC_ORIGINS || "").trim();
  const host = String(publicHost || "").trim().toLowerCase().split(":")[0];
  if (!raw || !host) return null;
  const entries = raw.split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const eqIdx = entry.indexOf("=");
      if (eqIdx <= 0) return null;
      const suffix = entry.slice(0, eqIdx).trim().toLowerCase().replace(/^\./, "");
      const origin = entry.slice(eqIdx + 1).trim().replace(/\/+$/, "");
      if (!suffix || !/^https?:\/\/[^/\s]+$/i.test(origin)) return null;
      return { suffix, origin };
    })
    .filter(Boolean)
    .sort((a, b) => b.suffix.length - a.suffix.length);
  for (const { suffix, origin } of entries) {
    if (host === suffix || host.endsWith(`.${suffix}`)) {
      return origin;
    }
  }
  return null;
}

const CATBOX_404_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>404 - File Not Found</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      background-color: #f7f7f8;
      background-image: 
        repeating-linear-gradient(45deg, rgba(0, 0, 0, 0.02) 0, rgba(0, 0, 0, 0.02) 1px, transparent 0, transparent 8px),
        repeating-linear-gradient(-45deg, rgba(0, 0, 0, 0.02) 0, rgba(0, 0, 0, 0.02) 1px, transparent 0, transparent 8px);
      color: #222;
      text-align: center;
      padding: 24px 16px;
    }
    .container {
      display: flex;
      flex-direction: column;
      align-items: center;
      max-width: 480px;
      width: 100%;
    }
    .error-code {
      font-size: 76px;
      font-weight: 700;
      color: #2b2e35;
      line-height: 1;
      letter-spacing: 2px;
      margin-bottom: 2px;
    }
    .question-mark {
      font-size: 28px;
      font-weight: 800;
      color: #00bcd4;
      line-height: 1;
      margin-bottom: 12px;
      user-select: none;
    }
    .character-img {
      display: block;
      width: 100%;
      max-width: 260px;
      height: auto;
      object-fit: contain;
      margin: 0 auto 20px auto;
      user-select: none;
      -webkit-user-drag: none;
    }
    .message {
      font-size: 15px;
      font-weight: 600;
      color: #2b2b2b;
      line-height: 1.5;
      margin-bottom: 24px;
    }
    .home-link {
      display: inline-block;
      padding: 7px 32px;
      border: 1.5px solid #2f7584;
      border-radius: 9999px;
      color: #4a3e7a;
      text-decoration: underline;
      font-size: 14px;
      font-weight: 500;
      transition: all 0.2s ease;
      background: transparent;
    }
    .home-link:hover {
      background: rgba(47, 117, 132, 0.08);
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="error-code">404</div>
    <div class="question-mark">?</div>
    <img class="character-img" src="data:image/webp;base64,${CHARACTER_WEBP_BASE64}" alt="404 Not Found">
    <div class="message">The file you're looking for doesn't exist<br>or has been removed.</div>
    <a href="/" class="home-link">Click me to go home</a>
  </div>
</body>
</html>`;

const CATBOX_404_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" width="400" height="300">
  <rect width="100%" height="100%" fill="#f7f7f8"/>
  <rect width="96%" height="94%" x="2%" y="3%" fill="none" stroke="#cbd5e1" stroke-width="2" stroke-dasharray="6 4" rx="8"/>
  <text x="50%" y="36%" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="56" font-weight="700" fill="#2b2e35" text-anchor="middle" letter-spacing="2">404</text>
  <text x="50%" y="50%" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="24" font-weight="800" fill="#00bcd4" text-anchor="middle">?</text>
  <!-- 猫耳シルエット -->
  <path d="M 182 188 Q 186 166 193 176 Q 200 171 207 176 Q 214 166 218 188 Z" fill="#2b2e35"/>
  <circle cx="194" cy="195" r="2.5" fill="#00bcd4"/>
  <circle cx="206" cy="195" r="2.5" fill="#00bcd4"/>
  <text x="50%" y="82%" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="13" font-weight="600" fill="#64748b" text-anchor="middle">FILE NOT FOUND OR REMOVED</text>
</svg>`;

function parseCookies(cookieHeader) {
  const list = {};
  if (!cookieHeader) return list;
  cookieHeader.split(";").forEach((cookie) => {
    const parts = cookie.split("=");
    if (parts.length >= 2) {
      const name = parts.shift().trim();
      try { list[name] = decodeURIComponent(parts.join("=").trim()); } catch (_) {}
    }
  });
  return list;
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function base64UrlEncode(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlDecode(value) {
  const padded = String(value).replace(/-/g, "+").replace(/_/g, "/") + "===".slice((String(value).length + 3) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

async function getSessionKey(meta) {
  // passwordHash は KV 内だけに保持する。旧レコードは平文パスワードから一時的に導出する。
  const material = meta?.passwordHash || (meta?.password ? `legacy:${meta.password}` : "");
  if (!material) return null;
  return crypto.subtle.importKey("raw", new TextEncoder().encode(material), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

async function createSessionToken(filename, meta) {
  const key = await getSessionKey(meta);
  if (!key) return null;
  const payload = base64UrlEncode(new TextEncoder().encode(JSON.stringify({ f: filename, e: Math.floor(Date.now() / 1000) + 3600 })));
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return `${payload}.${base64UrlEncode(new Uint8Array(signature))}`;
}

async function verifySessionToken(token, filename, meta) {
  if (!token) return false;
  const [payload, signature] = String(token).split(".");
  if (!payload || !signature) return false;
  try {
    const decoded = JSON.parse(new TextDecoder().decode(base64UrlDecode(payload)));
    if (decoded.f !== filename || !Number.isFinite(decoded.e) || decoded.e <= Math.floor(Date.now() / 1000)) return false;
    const key = await getSessionKey(meta);
    return Boolean(key) && await crypto.subtle.verify("HMAC", key, base64UrlDecode(signature), new TextEncoder().encode(payload));
  } catch (_) {
    return false;
  }
}

async function verifyPassword(inputPassword, meta) {
  if (typeof inputPassword !== "string" || !inputPassword || !meta) return false;
  if (meta.password && inputPassword === meta.password) return true;

  if (meta.passwordHash && meta.passwordSalt) {
    try {
      const saltBytes = new Uint8Array(meta.passwordSalt.match(/.{1,2}/g).map(byte => parseInt(byte, 16)));
      const enc = new TextEncoder();
      const keyMaterial = await crypto.subtle.importKey(
        "raw",
        enc.encode(inputPassword),
        { name: "PBKDF2" },
        false,
        ["deriveBits"]
      );
      const derivedBits = await crypto.subtle.deriveBits(
        {
          name: "PBKDF2",
          salt: saltBytes,
          iterations: 100000,
          hash: "SHA-256",
        },
        keyMaterial,
        256
      );
      const hashHex = Array.from(new Uint8Array(derivedBits))
        .map(b => b.toString(16).padStart(2, "0"))
        .join("");
      return hashHex === meta.passwordHash;
    } catch (e) {
      return false;
    }
  }
  return false;
}

function renderPasswordForm(filename, errorMsg = "") {
  const safeFilename = escapeHtml(filename);
  return `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>保護されたファイル - Access Restricted</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: #121316;
      color: #e2e8f0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
      padding: 20px;
    }
    .card {
      background: #1e2025;
      border: 1px solid rgba(255, 255, 255, 0.1);
      border-radius: 16px;
      padding: 32px 24px;
      width: 100%;
      max-width: 400px;
      text-align: center;
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.5);
    }
    .icon { font-size: 48px; margin-bottom: 12px; }
    h1 { font-size: 18px; margin-bottom: 8px; color: #ffffff; }
    .filename {
      font-size: 13px;
      color: #38bdf8;
      word-break: break-all;
      margin-bottom: 16px;
      font-family: monospace;
      background: rgba(56, 189, 248, 0.1);
      padding: 4px 8px;
      border-radius: 6px;
      display: inline-block;
    }
    p { font-size: 13px; color: #94a3b8; margin-bottom: 24px; line-height: 1.5; }
    input[type="password"] {
      width: 100%;
      height: 44px;
      background: #121316;
      border: 1px solid rgba(255, 255, 255, 0.15);
      border-radius: 8px;
      color: #ffffff;
      padding: 0 16px;
      font-size: 16px;
      outline: none;
      margin-bottom: 12px;
      text-align: center;
      letter-spacing: 2px;
    }
    input[type="password"]:focus { border-color: #6366f1; box-shadow: 0 0 0 2px rgba(99, 102, 241, 0.2); }
    button {
      width: 100%;
      height: 44px;
      background: #6366f1;
      color: #ffffff;
      border: none;
      border-radius: 8px;
      font-size: 14px;
      font-weight: bold;
      cursor: pointer;
      transition: background 0.2s;
    }
    button:hover { background: #4f46e5; }
    .error {
      color: #f43f5e;
      font-size: 13px;
      margin-top: 14px;
      font-weight: 500;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="icon">🔒</div>
    <h1>保護されたファイル</h1>
    <div class="filename">${safeFilename}</div>
    <p>このファイルを閲覧するには合言葉（パスワード）が必要です。</p>
    <form method="POST" action="">
      <input type="password" name="pwd" placeholder="🔑 合言葉を入力" autofocus required autocomplete="off">
      <button type="submit">閲覧する</button>
    </form>
    ${errorMsg ? `<div class="error">⚠️ ${errorMsg}</div>` : ""}
  </div>
</body>
</html>`;
}

// 🤖 SNSクローラー（Misskey / SummalyBot, Twitter, Discord, Slack 等）の判定
function isSocialCrawler(userAgent = "") {
  const ua = userAgent.toLowerCase();
  return (
    ua.includes("summalybot") ||
    ua.includes("misskey") ||
    ua.includes("twitterbot") ||
    ua.includes("discordbot") ||
    ua.includes("telegrambot") ||
    ua.includes("facebookexternalhit") ||
    ua.includes("whatsapp") ||
    ua.includes("line") ||
    ua.includes("linespider") ||
    ua.includes("slackbot") ||
    ua.includes("bluesky") ||
    ua.includes("mastodon")
  );
}

// 🖼️ SNSクローラー向け軽量 OGP HTML レスポンス生成（大容量バイナリ取得によるプレビュー失敗を完全防止）
function renderOgpHtml(filename, rawUrl, ext, isVideo, hasThumbnail = false) {
  const title = escapeHtml(filename);
  const siteName = "Cividge Media";
  // The preview is a representation of this Link, not a second public Link.
  const separator = rawUrl.includes("?") ? "&" : "?";
  const rawMediaUrl = escapeHtml(`${rawUrl}${separator}raw=1`);
  const videoThumbUrl = escapeHtml(`${rawUrl}${separator}preview=1`);
  const mediaUrl = escapeHtml(rawUrl);
  const thumbUrl = isVideo ? videoThumbUrl : rawMediaUrl;
  const mimeType = ext === "jpg" || ext === "jpeg" ? "image/jpeg" : (ext === "png" ? "image/png" : (ext === "webp" ? "image/webp" : "application/octet-stream"));

  return `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8">
  <title>${title}</title>
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta property="og:title" content="${title}">
  <meta name="description" content="${title} - Cividge Media">
  <meta property="og:description" content="${title} - Cividge Media">
  <meta name="twitter:description" content="${title} - Cividge Media">
  <meta property="og:site_name" content="${siteName}">
  <meta property="og:url" content="${mediaUrl}">
  ${!isVideo || hasThumbnail ? `<meta property="og:image" content="${thumbUrl}">
  <meta property="og:image:secure_url" content="${thumbUrl}">
  <meta property="og:image:type" content="${isVideo ? "image/webp" : mimeType}">` : ""}
  ${isVideo ? `
  <meta property="og:type" content="video.other">
  <meta property="og:video" content="${mediaUrl}">
  <meta property="og:video:secure_url" content="${mediaUrl}">
  <meta property="og:video:type" content="video/${ext === "webm" ? "webm" : "mp4"}">
  <meta name="twitter:card" content="player">
  ${hasThumbnail ? `<meta name="twitter:image" content="${thumbUrl}">` : ""}
  <meta name="twitter:player" content="${mediaUrl}">
  ` : `
  <meta property="og:type" content="article">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:image" content="${thumbUrl}">
  `}
</head>
<body style="margin:0;background:#0f172a;display:flex;align-items:center;justify-content:center;min-height:100vh;">
  ${isVideo ? `
  <video src="${mediaUrl}" ${hasThumbnail ? `poster="${thumbUrl}"` : ""} controls autoplay playsinline style="max-width:100%;max-height:100vh;"></video>
  ` : `
  <img src="${mediaUrl}" alt="${title}" style="max-width:100%;max-height:100vh;object-fit:contain;">
  `}
</body>
</html>`;
}

function wantsHumanNotFound(request) {
  return request.headers.get("sec-fetch-mode") === "navigate" ||
    request.headers.get("sec-fetch-dest") === "document" ||
    (request.headers.get("accept") || "").includes("text/html");
}

// Internal Cache API keys are versioned at a clean KV/DO authority cutover.
// The public URL and canonical Link key do not change.
const DELIVERY_CACHE_EPOCH = "6";
// R2 offload: unauthenticated, non-expiring stream media stored under
// objects/ may be 307-redirected to the matching R2 custom domain so Range
// seeks bypass Worker/KV quotas. Every condition is required. The caller
// still confirms physical presence with R2 head() before redirecting, and
// resolveOrigin runs only after the cheap local conditions pass (the
// original short-circuit order is preserved).
export function evaluateR2Offload({ hasPassword, expiresTimestamp, ext, r2Key, resolveOrigin }) {
  if (hasPassword) return null;
  if (expiresTimestamp) return null;
  if (!isStreamMediaExt(ext)) return null;
  if (!String(r2Key || "").startsWith("objects/")) return null;
  return resolveOrigin() || null;
}

export function deliveryCacheRequest(request, projectionFingerprint = "") {
  const url = new URL(request.url);
  const representations = ["preview", "raw", "thumb"].filter(name => url.searchParams.has(name));
  url.search = "";
  for (const name of representations) url.searchParams.set(name, "1");
  if (wantsHumanNotFound(request)) url.searchParams.set("__cividge_human", "1");
  url.searchParams.set("__cividge_cache_epoch", DELIVERY_CACHE_EPOCH);
  if (projectionFingerprint) url.searchParams.set("__cividge_projection", projectionFingerprint);
  return new Request(url.toString(), request);
}

// Syntactic parse of a single-range `Range: bytes=...` header into the shape
// R2 expects ({ offset, length } / { offset } / { suffix }). Multi-range and
// malformed headers return null, meaning "ignore the Range" (RFC 9110 allows
// a server to ignore Range); satisfiability is decided by R2 itself and read
// back from the returned object's `range`/`size`.
export function parseBytesRange(header) {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(header).trim());
  if (!match) return null;
  const [, start, end] = match;
  if (start === "" && end === "") return null;
  if (start === "") {
    const suffix = Number(end);
    return Number.isFinite(suffix) && suffix > 0 ? { suffix } : null;
  }
  const offset = Number(start);
  if (!Number.isFinite(offset)) return null;
  if (end === "") return { offset };
  const last = Number(end);
  if (!Number.isFinite(last) || last < offset) return null;
  return { offset, length: last - offset + 1 };
}

async function projectionCacheRequest(request, value, metadata) {
  // An ephemeral cache key, not another record or authority. Every request must
  // observe the Link projection before it can reuse bytes for that projection.
  const serialized = JSON.stringify([value, Object.keys(metadata).sort().map(key => [key, metadata[key]])]);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(serialized));
  const fingerprint = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  return deliveryCacheRequest(request, fingerprint);
}

function renderNotFoundResponse(request, cdnCacheSeconds = 300, context = null) {
  const headers = {
    // 公開メディアの miss は短時間負のキャッシュに載せる（DoS・枠枯渇防止）
    "Cache-Control": cdnCacheSeconds > 0 ? `public, max-age=0, s-maxage=${cdnCacheSeconds}` : "no-store",
    ...(cdnCacheSeconds > 0 ? { "Cloudflare-CDN-Cache-Control": `public, max-age=${cdnCacheSeconds}` } : {}),
  };

  const isHtml = wantsHumanNotFound(request);
  const res = new Response(isHtml ? CATBOX_404_HTML : CATBOX_404_SVG, {
    status: 404,
    headers: {
      ...headers,
      "Content-Type": isHtml ? "text/html; charset=utf-8" : "image/svg+xml; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
    },
  });

  // Negative responses may be cached downstream, but not stored in Cache API:
  // Worker cache must never establish absence before current KV observation.

  return res;
}

function renderOriginUnavailableResponse(request) {
  return new Response(request.method === "HEAD" ? null : "Media temporarily unavailable", {
    status: 503,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "Cloudflare-CDN-Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

// Cache public bytes only. A hit saves an origin read, never a Link observation.
function saveResponseToEdgeCache(request, res, context, hasPassword = false, cacheRequest = deliveryCacheRequest(request)) {
  if (
    !hasPassword &&
    request.method === "GET" &&
    res &&
    res.status === 200 &&
    typeof caches !== "undefined" &&
    caches.default
  ) {
    try {
      const write = caches.default.put(cacheRequest, res.clone()).catch(() => {});
      context?.waitUntil?.(write);
    } catch (_) {}
  }
}

function capCacheToExpiry(defaultSeconds, expiresAt) {
  if (!expiresAt) return defaultSeconds;
  const remainingSeconds = Math.floor((Number(expiresAt) - Date.now()) / 1000);
  return Math.max(0, Math.min(defaultSeconds, remainingSeconds));
}

export function publicMediaCacheLifetimes(env, { cachePolicy = "BOARD", isVideoOrAudio = false,
  hasManagedOrigin = true, expiresAt = null } = {}) {
  const boardSeconds = hasGlobalPurgeConfiguration(env)
    ? 86400 : (isVideoOrAudio ? 14400 : 3600);
  const originSafetyCap = hasManagedOrigin ? Infinity : 86400;
  const edgeSeconds = Math.min(cachePolicy === "PUBLISHED" ? 7 * 86400 : boardSeconds, originSafetyCap);
  return {
    browserSeconds: capCacheToExpiry(Math.min(boardSeconds, edgeSeconds), expiresAt),
    edgeSeconds: capCacheToExpiry(edgeSeconds, expiresAt),
  };
}

function setPublicMediaCacheHeaders(headers, lifetimes, hasPassword) {
  if (hasPassword) {
    headers.set("Cache-Control", "private, no-store");
    headers.set("Cloudflare-CDN-Cache-Control", "private, no-store");
    headers.set("Vary", "Cookie, Accept-Encoding");
  } else {
    // Cache API uses s-maxage for the edge; browsers use max-age.
    headers.set("Cache-Control", `public, max-age=${lifetimes.browserSeconds}, s-maxage=${lifetimes.edgeSeconds}`);
    headers.set("Cloudflare-CDN-Cache-Control", `public, max-age=${lifetimes.edgeSeconds}`);
    headers.set("Vary", "Accept-Encoding");
  }
}

// Cloudflare のゾーン単位パージを設定した運用だけ、公開メディアの CDN TTL を延ばす。
// 片方でも未設定なら従来の短い TTL に戻るため、pages.dev 単独運用の挙動は変わらない。
function hasGlobalPurgeConfiguration(env) {
  return Boolean(
    env?.CLOUDFLARE_ZONE_ID &&
    (env?.CLOUDFLARE_PURGE_TOKEN || env?.CLOUDFLARE_API_TOKEN)
  );
}

// アップロード時に台帳へ保存した実寸を、直リンクを事前解析するクライアントへ渡す。
function setImageDimensionHeaders(headers, meta = {}) {
  const width = Math.floor(Number(meta.w ?? meta.width));
  const height = Math.floor(Number(meta.h ?? meta.height));
  if (width > 0 && height > 0) {
    headers.set("X-Image-Width", String(width));
    headers.set("X-Image-Height", String(height));
  }
}

export async function onRequest(context) {
  const { request, env } = context;
  const isHead = request.method === "HEAD";

  // ⚡ CORS プリフライト（OPTIONS）は最前線で即時204返却（無駄な処理・待機時間を完全排除）
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
        "Access-Control-Allow-Headers": "Range, If-Range, Content-Type",
        "Access-Control-Max-Age": "86400",
      },
    });
  }

  // Cache cannot precede routing, current Link observation or password gating.
  const edgeCache = typeof caches !== "undefined" ? caches.default : null;
  // The compatibility probe must reach the current relay-id resolution. An
  // old cached SVG 404 is not proof that this Pages host is registered.
  const characterProbe = /(?:^|\/)404-character\.webp$/.test(new URL(request.url).pathname);
  const previewRequested = new URL(request.url).searchParams.has("preview");
  if (!["GET", "HEAD", "POST"].includes(request.method)) return new Response("Method Not Allowed", {
    status: 405, headers: { "Allow": "GET, HEAD, POST, OPTIONS", "Cache-Control": "no-store" } });

  const url = new URL(request.url);
  const pathname = url.pathname;
  // 🛡️ メディア配信エッジ判定:
  // KV Worker / 配信エッジへの非メディアリクエストやトップページアクセスは即時404返却
  const isMainApp = url.hostname === "cividge.pages.dev" || url.hostname === "localhost" || url.hostname === "127.0.0.1";
  const isDeliveryEdge = !isMainApp;

  // workers.dev は管理 API の接続先としては残すが、公開メディアの配信入口には
  // しない。f5.si Zone の URL Rewrite / Rate Limit を迂回して Worker を直接
  // 叩かれる経路を閉じる。`/api/*` は server.js が先に処理するため影響しない。
  // URL 内部名ではなく受信 Host を使う。Custom Domain で実行される Worker は
  // 内部 URL が workers.dev を指す場合があるため、前者で判定すると正規配信まで
  // 誤って遮断してしまう。
  const requestHost = (request.headers.get("Host") || url.hostname).toLowerCase().split(":")[0];
  if (requestHost.endsWith(".workers.dev")) {
    return renderNotFoundResponse(request, 86400, context);
  }

  const allowedRelayHosts = String(env?.STATIC_RELAY_PUBLIC_HOSTS || "")
    .split(",").map((host) => host.trim().toLowerCase()).filter(Boolean);

  // 静的 Pages 互換レイヤーは query ではなく内部パスで印を渡す。
  // 背後ドメイン側で query を捨てても、どの公開入口の台帳を参照すべきか失わない。
  // サポートする形式は一つだけ: /r/<relay-name>/<file>。
  // relay identifier は輸送情報であり、canonical Link identity ではない。
  const STATIC_RELAY_PATH_PREFIX = "r/";
  let rawFilename = pathname.replace(/^\/+/, "");
  let pathRelayHost = "";
  const hasStaticRelayPathMarker = rawFilename.startsWith(STATIC_RELAY_PATH_PREFIX);
  if (hasStaticRelayPathMarker) {
    rawFilename = rawFilename.slice(STATIC_RELAY_PATH_PREFIX.length);
    const slashIdx = rawFilename.indexOf("/");
    if (slashIdx === -1) return renderNotFoundResponse(request, 86400, context);
    const segment = rawFilename.slice(0, slashIdx).toLowerCase();
    const exact = allowedRelayHosts.filter((h) => h === segment);
    const matches = exact.length ? exact : allowedRelayHosts.filter((h) => h.split(".")[0] === segment);
    if (matches.length !== 1) return renderNotFoundResponse(request, 86400, context);
    pathRelayHost = matches[0];
    rawFilename = rawFilename.slice(slashIdx + 1);
  }
  if (rawFilename.startsWith("404-character.")) {
    return new Response(getCharacterWebpBytes(), {
      status: 200,
      headers: {
        "Content-Type": "image/webp",
        "Cache-Control": "public, max-age=31536000, immutable",
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Expose-Headers": "X-Cividge-Relay-Host",
        "X-Cividge-Relay-Host": pathRelayHost || requestHost,
      },
    });
  }
  if (rawFilename.startsWith("api/")) {
    return renderNotFoundResponse(request, 300, context);
  }

  let filename = rawFilename;
  try {
    filename = decodeURIComponent(rawFilename);
  } catch (e) {
    filename = rawFilename;
  }

  if (!filename) {
    return renderNotFoundResponse(request, 300, context);
  }

  const extMatch = pathname.match(DELIVERY_EXT_RE) || filename.match(DELIVERY_EXT_RE);
  if (!extMatch) {
    return renderNotFoundResponse(request, 86400, context);
  }

  // 🛡️ ファイル名長上限ガード: 100文字を超えるリクエストはKVを検索せず即座に404（24時間キャッシュ）
  if (Array.from(filename).length > 100) {
    return renderNotFoundResponse(request, 86400, context);
  }

  let targetCid = null;
  let meta = {};
  let resolvedKvKey = "";
  if (env?.CIVIDGE_KV) {
    try {
      const currentHost = url.hostname.toLowerCase();
      // Exactly one canonical key. Query strings and Referer cannot select a
      // different Link identity.
      const targetHost = pathRelayHost || currentHost;

      // [INV-DELIVERY-005] [INV-DELIVERY-006] 総当り・単体キー特権フォールバックを完全排除し、特定ホストのキーのみ1回直撃照会
      const resolvedHost = targetHost;
      const targetLookupKey = `${resolvedHost}:${filename}`;
      const kvRes = await env.CIVIDGE_KV.getWithMetadata(targetLookupKey);

      if (kvRes && (kvRes.value !== undefined && kvRes.value !== null)) {
        targetCid = kvRes.value || "";
        meta = kvRes.metadata || {};
        resolvedKvKey = targetLookupKey;
        meta.__resolvedPublicHost = resolvedHost;
      }
    } catch (kvErr) {
      console.warn("CIVIDGE_KV get error:", kvErr);
      return renderOriginUnavailableResponse(request);
    }
  } else return renderOriginUnavailableResponse(request);

  // 🛡️ 台帳存在チェック（ランダムパス攻撃防御）:
  // 台帳に存在しないファイル名は、R2 / IPFS どちらのストレージも検索しない。
  // 攻撃で上流アクセスを発生させず、エッジ最前線で即座に 404 返却する。
  // Backend is an explicit delivery projection field. A CID never doubles as
  // a storage-kind marker, and a present but malformed projection is 503.
  const projectedBackend = meta.b || meta.backend;
  const projectedCid = meta.c_cid || meta.contentCid || targetCid || meta.c || meta.cid || "";
  if (projectedCid && !/^(Qm[1-9A-HJ-NP-Za-km-z]{44}|b[a-z2-7]{20,})$/.test(projectedCid)) {
    return renderOriginUnavailableResponse(request);
  }
  let isR2Record = projectedBackend === "r2";
  let isIpfsRecord = ["filebase", "filebase_rpc"].includes(projectedBackend) &&
    Boolean(projectedCid);
  let hasValidLedgerRecord = Boolean(isIpfsRecord || isR2Record);
  if (!hasValidLedgerRecord) {
    // Only an authoritative KV miss is 404. A present but unusable projection
    // cannot prove that the Link is absent.
    return resolvedKvKey ? renderOriginUnavailableResponse(request) : renderNotFoundResponse(request, 60, context);
  }

  // ⏳ 時限アップロードの有効期限チェック（期限切れは即座に404、短縮キー e にも対応）
  const expiresTimestamp = meta.e ? (meta.e * 1000) : meta.expiresAt;
  if (expiresTimestamp && Date.now() > Number(expiresTimestamp)) {
    // Expiry is a read-only Link availability decision.  Cleanup is an explicit
    // mutation because this request cannot authoritatively prove final reference.
    return renderNotFoundResponse(request, 60, context);
  }

  // 🌐 配信ドメイン制限チェック（各ドメインは完全独立：設定されたドメイン以外からのアクセスは即座に404で遮断）
  const allowedDomain = meta.d || meta.allowedHost;
  if (allowedDomain && typeof allowedDomain === "string" && allowedDomain.trim()) {
    const allowedHostnames = allowedDomain.split(",").map(h => h.trim().toLowerCase().replace(/^https?:\/\//, "").split('/')[0].split(':')[0]).filter(Boolean);
    // 静的入口を正規に経由した場合は、入口側の台帳ホストを検証対象にする。
    const currentHostname = meta.__resolvedPublicHost || url.hostname.toLowerCase();
    if (allowedHostnames.length > 0 && !allowedHostnames.includes(currentHostname)) {
      return renderNotFoundResponse(request, 60, context);
    }
  }

  // 🔒 パスワード保護の検証ゲート
  const hasPassword = Boolean(meta.password || meta.passwordHash);
  if (hasPassword) {
    const cookies = parseCookies(request.headers.get("Cookie"));
    const cookieKey = "auth_" + encodeURIComponent(filename);
    const authCookie = cookies[cookieKey];

    const sessionScope = `${resolvedKvKey}:${meta.g || 0}:${meta.oid || ""}`;
    const isSessionAuthed = request.method !== "POST" && await verifySessionToken(authCookie, sessionScope, meta);

    if (request.method === "POST") {
      try {
        const formData = await request.formData();
        const pwd = formData.get("pwd");
        if (await verifyPassword(pwd, meta)) {
          const sessionToken = await createSessionToken(sessionScope, meta);
          if (!sessionToken) throw new Error("Unable to create session");
          return new Response(null, {
            status: 303,
            headers: {
              "Location": request.url,
              "Cache-Control": "private, no-store",
              "Cloudflare-CDN-Cache-Control": "no-store",
              "Set-Cookie": `${cookieKey}=${encodeURIComponent(sessionToken)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=3600`,
            },
          });
        } else {
          // Limited friction for sequential retries, not a concurrency/rate
          // limit and not a reduction in KV or PBKDF2 work already performed.
          await new Promise(resolve => setTimeout(resolve, 3000));
          return new Response(renderPasswordForm(filename, "合言葉（パスワード）が正しくありません"), {
            status: 403,
            headers: {
              "Content-Type": "text/html; charset=utf-8",
              "Cache-Control": "private, no-cache, no-store",
              "Cloudflare-CDN-Cache-Control": "no-store",
              "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
              "X-Frame-Options": "DENY",
              "Referrer-Policy": "no-referrer",
            },
          });
        }
      } catch (postErr) {
        await new Promise(resolve => setTimeout(resolve, 3000));
        return new Response(renderPasswordForm(filename, "入力処理でエラーが発生しました"), {
          status: 400,
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "private, no-cache, no-store",
            "Cloudflare-CDN-Cache-Control": "no-store",
            "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
            "X-Frame-Options": "DENY",
            "Referrer-Policy": "no-referrer",
          },
        });
      }
    }

    if (!isSessionAuthed) {
      return new Response(renderPasswordForm(filename), {
        status: 200,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "private, no-cache, no-store",
          "Cloudflare-CDN-Cache-Control": "no-store",
          "Vary": "Cookie",
          "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
          "X-Frame-Options": "DENY",
          "Referrer-Policy": "no-referrer",
        },
      });
    }
  }

  if (request.method === "POST") return new Response("Method Not Allowed", {
    status: 405, headers: { "Allow": "GET, HEAD, OPTIONS", "Cache-Control": "no-store" } });

  if (previewRequested) {
    // Public delivery still performs exactly one canonical Link KV lookup.
    // This dependent representation inherits Link expiry and password gating.
    if (!isVideoExt(extMatch[1])) {
      return new Response("No video preview", { status: 404, headers: { "Cache-Control": "no-store" } });
    }
    let expectedKey;
    try { expectedKey = thumbnailR2Key(meta.oid); } catch (_) {
      return renderOriginUnavailableResponse(request);
    }
    if (!meta.th) return new Response("Preview unavailable", { status: 404, headers: { "Cache-Control": "no-store" } });
    if (meta.th !== expectedKey) return renderOriginUnavailableResponse(request);
    if (!env.R2_BUCKET) return renderOriginUnavailableResponse(request);
    let thumbnail;
    try { thumbnail = await env.R2_BUCKET.get(expectedKey); }
    catch (_) { return renderOriginUnavailableResponse(request); }
    if (!thumbnail) return renderOriginUnavailableResponse(request);
    return new Response(request.method === "HEAD" ? null : thumbnail.body, {
      status: 200,
      headers: { "Content-Type": "image/webp", "Cache-Control": "no-store",
        "Access-Control-Allow-Origin": "*", "X-Content-Type-Options": "nosniff" },
    });
  }

  // 🤖 SNSクローラー（Misskey Summaly, Twitter, Discord等）への OGP HTML 即時応答
  // OGP HTML を即座に返すことで、Misskey/SummalyBot がメタデータとサムネイル画像を確実に取得・カード展開できるようにする
  const userAgent = request.headers.get("user-agent") || "";
  const acceptHeader = (request.headers.get("accept") || "").toLowerCase();
  const isImageAccept = acceptHeader.startsWith("image/") || (acceptHeader.includes("image/") && !acceptHeader.includes("text/html"));
  const isRawRequested = url.searchParams.has("raw") || url.searchParams.has("thumb");
  const crawlerExt = extMatch[1].toLowerCase();
  const isCrawlerVideo = (crawlerExt === "mp4" || crawlerExt === "webm");
  if (!hasPassword && !isRawRequested && !isImageAccept && isSocialCrawler(userAgent)) {
    const ogpHtml = renderOgpHtml(filename, request.url, crawlerExt, isCrawlerVideo, Boolean(meta.th));
    return new Response(ogpHtml, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        // Worker Cache のキーは User-Agent を分離しない。OGP HTML を共有
        // キャッシュに置くと通常の直リンクへ誤配信し得るのでキャッシュしない。
        "Cache-Control": "no-store",
        "Cloudflare-CDN-Cache-Control": "no-store",
        "Access-Control-Allow-Origin": "*",
      },
    });
  }

  const rangeHeader = request.headers.get("Range");
  const currentCacheRequest = !hasPassword ? await projectionCacheRequest(request, targetCid, meta) : null;
  // Range requests bypass the full-object edge cache: a cached 200 must not
  // answer a seek. The origin branches below honour Range themselves.
  if (!hasPassword && !characterProbe && edgeCache && !rangeHeader) {
    try {
      const cached = await edgeCache.match(isHead ? new Request(currentCacheRequest, { method: "GET" }) : currentCacheRequest);
      if (cached && (cached.status === 200 || cached.status === 206)) {
        const headers = new Headers(cached.headers);
        // A cache hit must not newly grant freshness beyond Link validity.
        const capHeader = name => {
          const value = headers.get(name);
          if (value) headers.set(name, value.replace(/(s-maxage|max-age)=(\d+)/g,
            (_, directive, seconds) => `${directive}=${capCacheToExpiry(Number(seconds), expiresTimestamp)}`));
        };
        capHeader("Cache-Control");
        capHeader("Cloudflare-CDN-Cache-Control");
        return new Response(isHead ? null : cached.body, { status: cached.status, headers });
      }
    } catch (_) {}
  }

  // (削除済み) KV 直収納 (backend="kv" / blob_) の配信分岐は、台帳妥当性
// チェックで常時 503 となり到達不能だったため 2026-11-12 のレビューで
// 撤去した。KV は配信射影であり、バイトの正本は R2/Filebase/Kubo の
// Placement 側にある (INVARIANTS の legacy 切り捨て方針とも一致)。

// ⚡ 3.5. R2 ストレージの配信処理（台帳が R2 の場合は R2 バケットを優先検索）
  // See: [INV-DELIVERY-004] (R2 と IPFS の相互排他ルーティング ＆ R2→Kubo フォールバック)
  const isOriginR2 = projectedBackend === "r2";
  const isR2 = !isIpfsRecord && Boolean(isR2Record || isOriginR2);
  if (isR2) {
    if (env && env.R2_BUCKET) {
      try {
        const r2Key = meta.s3Key || meta.k_s3 || filename;
        const extLower = extMatch[1].toLowerCase();
        const isVideo = isVideoExt(extLower);
        const isAudio = isAudioExt(extLower);
        // Unauthenticated, non-expiring R2 video/audio under `objects/` can
        // 307-redirect to the matching R2 custom domain so 206 Range seeks
        // bypass Worker/KV quotas while preserving R2->Kubo fallback via head().
        const r2PublicOrigin = evaluateR2Offload({
          hasPassword, expiresTimestamp, ext: extLower, r2Key,
          resolveOrigin: () => resolveR2PublicOrigin(env, requestHost),
        });
        if (r2PublicOrigin) {
          const head = await env.R2_BUCKET.head(r2Key).catch(() => null);
          if (head) {
            return new Response(null, {
              status: 307,
              headers: {
                "Location": `${r2PublicOrigin}/${r2Key}`,
                "Cache-Control": "no-store",
                "Access-Control-Allow-Origin": "*",
                "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
                "Vary": "Host",
              },
            });
          }
        }
        const parsedRange = parseBytesRange(rangeHeader);
        let r2Obj = await env.R2_BUCKET.get(r2Key, parsedRange ? { range: parsedRange } : undefined);
        if (parsedRange && !r2Obj) {
          // An unsatisfiable range can surface as a null get. Distinguish it
          // from a missing object: existing object -> 416, missing -> fall
          // through to the existing Kubo/IPFS fallback below.
          const head = await env.R2_BUCKET.head(r2Key).catch(() => null);
          if (head) {
            return new Response(null, {
              status: 416,
              headers: {
                "Content-Range": `bytes */${head.size}`,
                "Accept-Ranges": "bytes",
                "Access-Control-Allow-Origin": "*",
                "Cache-Control": "no-store",
              },
            });
          }
        }
        if (r2Obj) {
          const headers = new Headers();
          headers.set("Access-Control-Allow-Origin", "*");
          headers.set("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
          headers.set("Access-Control-Expose-Headers", "Content-Range, Content-Length, Accept-Ranges, X-Image-Width, X-Image-Height");
          headers.set("Content-Disposition", `inline; filename="${encodeURIComponent(filename)}"`);
          headers.set("X-Content-Type-Options", "nosniff");
          headers.set("Accept-Ranges", "bytes");
          setImageDimensionHeaders(headers, meta);
          const cacheLifetimes = publicMediaCacheLifetimes(env, {
            cachePolicy: meta.cp || "BOARD",
            isVideoOrAudio: isVideo || isAudio,
            expiresAt: expiresTimestamp,
          });
          r2Obj.writeHttpMetadata(headers);
          setPublicMediaCacheHeaders(headers, cacheLifetimes, hasPassword);
          // Honour Range when R2 actually served a slice (r2Obj.range is set
          // only then). saveResponseToEdgeCache stores 200s only, so a 206 is
          // never written into the full-object cache.
          let status = 200;
          const served = r2Obj.range;
          if (parsedRange && served && Number.isFinite(served.offset) && Number.isFinite(served.length)) {
            status = 206;
            headers.set("Content-Range", `bytes ${served.offset}-${served.offset + served.length - 1}/${r2Obj.size}`);
            headers.set("Content-Length", String(served.length));
          } else if (Number.isFinite(r2Obj.size)) {
            headers.set("Content-Length", String(r2Obj.size));
          }
          const res = new Response(isHead ? null : r2Obj.body, { status, headers });
          saveResponseToEdgeCache(request, res, context, hasPassword, currentCacheRequest);
          return res;
        }
      } catch (r2Err) {
        console.warn("R2 read error:", r2Err);
      }
    }

    // 🪐 R2 実体未検出時の Kubo / IPFS フォールバック判定:
    // contentCid が記録されており、Kubo/IPFS に実体が移行している可能性がある場合は IPFS 探索へ
    const r2ContentCid = projectedCid || null;
    if (!r2ContentCid) {
      return renderOriginUnavailableResponse(request);
    }
    // contentCid が存在する場合は、Filebase を除外した IPFS ゲートウェイルーティングへフォールスルー
  }

  // 候補ターゲット（CID、S3Key、ファイル名）を順次試行
  const r2ContentCid = projectedCid || null;
  const candidates = [];
  if (r2ContentCid) {
    candidates.push(r2ContentCid);
  } else if (targetCid) {
    candidates.push(targetCid);
  }
  const effectiveS3Key = meta.k_s3 || meta.s3Key;
  if (effectiveS3Key && !candidates.includes(effectiveS3Key)) candidates.push(effectiveS3Key);
  if (!candidates.includes(filename)) candidates.push(filename);

  // 🪐 複数公共IPFSゲートウェイとピン状態に応じた動的優先ルーティング
  // See: [INV-DELIVERY-002] (ストレージ状態に応じたゲートウェイ動的ルーティング)
  const isKuboPinned = meta.kuboStatus === "pinned" || Boolean((meta.f || 0) & 2);
  const isUnpinned = Boolean(meta.unpinned) || Boolean((meta.f || 0) & 1);

  // Control-plane config is read only after the canonical Link lookup and
  // cache miss. A gateway failure never mutates Object/Link/Placement state.
  let publicGateways;
  try {
    publicGateways = orderPublicGateways(await readGatewayConfig(env), request.cf?.continent, request.cf?.country);
  } catch (_) {
    return renderOriginUnavailableResponse(request);
  }
  const filebaseGateway = "https://ipfs.filebase.io/ipfs";

  // 自宅 Kubo の専用公開ゲートウェイ（環境変数 KUBO_GATEWAY_URL があれば最優先）
  const customKuboGateway = (env && env.KUBO_GATEWAY_URL ? env.KUBO_GATEWAY_URL : "").trim().replace(/\/$/, "");

  let orderedGateways = [];
  if (customKuboGateway) {
    orderedGateways.push(customKuboGateway);
  }

  if (isOriginR2) {
    // ⚡ R2 起源ファイル（Kubo移行後）:
    // Filebase には最初から保存されていないため、Filebase ゲートウェイは 100% 完全に除外（無駄打ち・帯域浪費・404待機を根絶）。
    // 公共ゲートウェイ群（DHT経由で自宅Kuboからブロックを取得）のみを探索。
    orderedGateways.push(...publicGateways);
  } else if (isKuboPinned) {
    // 🟣 自宅 Kubo 保全済み:
    // DHT 経由で自宅 Kubo からブロックを取り寄せる公共GWを最優先にし、Filebase 帯域消費をゼロ化。
    // 自宅 PC が電源オフの時だけ、Filebase を最後のフォールバックとして叩いて 404 を防ぐ。
    orderedGateways.push(...publicGateways, filebaseGateway);
  } else {
    // 🟢 Filebase ピン留め中 または 🌊 アンピン漂流中:
    // 最もデータ実体・エッジキャッシュが最後まで残存している Filebase を最優先で叩いて即座に救出。
    // Filebase で見つからない（完全にGC消去された）場合は、フォールバックとして公共GWを探索する。
    // Public cache policy is independent of this upstream candidate order.
    orderedGateways.push(filebaseGateway, ...publicGateways);
  }

  // ⏱️ 登録からの経過時間判定（30秒以内ならアップロード直後の初期同期中とみなす猶予ステート）
  // See: [INV-DELIVERY-001] (台帳存在時の 404 キャッシュ禁止 / Grace Period)
  const registeredTime = meta.registeredAt || (meta.t ? meta.t * 1000 : 0) || meta.lastModified || 0;
  const isWithinGracePeriod = registeredTime > 0 && (Date.now() - registeredTime < 30000);

  // Origin-protection cache is independent of the public Cache Policy.
  // Cached bytes do not attest a live Filebase/Kubo Placement or prevent GC.
  const UPSTREAM_CACHE_SECONDS = capCacheToExpiry(isUnpinned ? (7 * 86400) : 31536000, expiresTimestamp);
  // Total wall-clock budget for the whole gateway fallback chain
  // (candidates x gateways x attempts). Without it, serial 6s timeouts
  // could stack to ~250s. Exhaustion lands on the same origin-
  // unavailable response as an all-gateways failure (503, no-store).
  const IPFS_FALLBACK_BUDGET_MS = 25000;

  let upstreamResponse = null;
  const maxFetchAttempts = isWithinGracePeriod ? 2 : 1; // 30秒以内の初期同期なら1回自動リトライ
  const fallbackDeadline = Date.now() + IPFS_FALLBACK_BUDGET_MS;

  for (let attempt = 0; attempt < maxFetchAttempts; attempt++) {
    if (Date.now() >= fallbackDeadline) break;
    if (attempt > 0) {
      // 1回目の失敗後、1.2秒待機して Filebase のインデックス完了を待つ
      await new Promise(r => setTimeout(r, 1200));
    }

    for (const candidate of candidates) {
      if (Date.now() >= fallbackDeadline) break;
      for (const gw of orderedGateways) {
        const remainingMs = fallbackDeadline - Date.now();
        if (remainingMs <= 0) break;
        try {
          upstreamResponse = await fetch(`${gw}/${candidate}`, {
            method: isHead ? "HEAD" : "GET",
            redirect: "follow",
            signal: AbortSignal.timeout(Math.min(6000, remainingMs)),
            headers: {
              "User-Agent": "Cividge-KV-Relay/1.0",
              ...(request.headers.get("Range") ? { "Range": request.headers.get("Range") } : {}),
              ...(request.headers.get("If-Range") ? { "If-Range": request.headers.get("If-Range") } : {}),
            },
            cf: {
              cacheEverything: !hasPassword,
              ...(hasPassword ? { cacheTtl: 0 } : {
                // 30秒以内の初期同期中は 404 を絶対に Worker キャッシュしない (0秒)
                cacheTtlByStatus: { "200-299": UPSTREAM_CACHE_SECONDS, "404": 0, "500-599": 0 }
              }),
            },
          });

          if (upstreamResponse && upstreamResponse.ok) {
            break;
          }
        } catch (err) {
          console.warn(`Upstream fetch attempt failed for ${gw}/${candidate}:`, err.name === "TimeoutError" ? "Timeout (6s)" : err.message || err);
        }
      }
      if (upstreamResponse && upstreamResponse.ok) {
        break;
      }
    }
    if (upstreamResponse && upstreamResponse.ok) {
      break;
    }
  }

  if (!upstreamResponse || !upstreamResponse.ok) {
    // ⚠️ 登録から30秒以内のファイルは初期同期ラグの可能性が高いため、エッジに404を焼き付けない (0秒 / no-store)
    // 30秒を超えた長期不在（自宅ノードオフライン等）は、Worker防護のため通常通り60秒キャッシュする
    return renderOriginUnavailableResponse(request);
  }

  const headers = new Headers();
  headers.set("Access-Control-Allow-Origin", "*");
  headers.set("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
  headers.set("Access-Control-Expose-Headers", "Content-Range, Content-Length, Accept-Ranges, X-Image-Width, X-Image-Height");
  headers.set("Content-Disposition", `inline; filename="${encodeURIComponent(filename)}"`);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Accept-Ranges", "bytes");  // 常に宣言（iOS Safari等がシーク非対応と誤判定するのを防止）
  setImageDimensionHeaders(headers, meta);

  // Public browser/edge cache is independent of the upstream gateway fetch cache.
  const isVideo = isVideoExt(extMatch[1]);
  const isAudio = isAudioExt(extMatch[1]);
  const cacheLifetimes = publicMediaCacheLifetimes(env, {
    cachePolicy: meta.cp || "BOARD",
    isVideoOrAudio: isVideo || isAudio,
    hasManagedOrigin: isKuboPinned || (!isOriginR2 && !isUnpinned),
    expiresAt: expiresTimestamp,
  });
  setPublicMediaCacheHeaders(headers, cacheLifetimes, hasPassword);

  const contentLength = upstreamResponse.headers.get("content-length");
  if (contentLength) {
    headers.set("Content-Length", contentLength);
  }
  // 206 Partial Content 対応: 動画・音声シーク再生に必須
  const contentRange = upstreamResponse.headers.get("content-range");
  if (contentRange) {
    headers.set("Content-Range", contentRange);
  }


  const ext = extMatch[1].toLowerCase();
  headers.set("Content-Type", MIME_TYPES[ext] || upstreamResponse.headers.get("content-type") || "application/octet-stream");

  const res = new Response(isHead ? null : upstreamResponse.body, {
    status: upstreamResponse.status,  // 200 or 206 をそのまま返す
    headers,
  });
  saveResponseToEdgeCache(request, res, context, hasPassword, currentCacheRequest);
  return res;
}
