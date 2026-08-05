// The signed-in session for the Hirth Group.
//
// Its own cookie, its own secret, its own roster. Anything else served from
// this deploy is a different system with a different door: a session minted
// here opens nothing there, and nothing minted there opens anything here.
//
// A cookie holding the username with an HMAC over it, so the browser can read
// it but cannot rewrite it into somebody else. The secret comes from
// HIRTH_SESSION_SECRET, falling back to SESSION_SECRET, falling back to a
// constant. Set one:
//
//   Cloudflare -> Workers & Pages -> this project -> Settings -> Variables
//   HIRTH_SESSION_SECRET = <40+ random characters>   (add it as a Secret)

const FALLBACK_SECRET = "hirth-session-v1-change-me-in-pages-env";
const COOKIE = "hirth_sess";
// Two minutes on purpose. Every Hirth page pings /api/me once a
// minute and each ping re-issues the cookie, so an open tab never lapses.
// Close the tab and nothing renews it: the session is dead within two minutes
// and the next visit asks for a password.
const TTL_MINUTES = 2;

const enc = new TextEncoder();

function b64url(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function unb64url(s) {
  s = String(s).replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function key(env) {
  const secret =
    (env && (env.HIRTH_SESSION_SECRET || env.SESSION_SECRET)) || FALLBACK_SECRET;
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);
}

// Constant-time compare, so a signature cannot be guessed a byte at a time.
function sameBytes(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function mint(env, user) {
  const body = b64url(
    enc.encode(JSON.stringify({ u: String(user).toLowerCase(), x: Date.now() + TTL_MINUTES * 60_000 }))
  );
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await key(env), enc.encode(body)));
  return body + "." + b64url(sig);
}

// Returns the signed-in username, or null.
export async function read(request, env) {
  const raw = (request.headers.get("Cookie") || "").match(/(?:^|;\s*)hirth_sess=([^;]+)/)?.[1];
  if (!raw) return null;
  const dot = raw.lastIndexOf(".");
  if (dot < 1) return null;
  const body = raw.slice(0, dot);
  try {
    const want = new Uint8Array(await crypto.subtle.sign("HMAC", await key(env), enc.encode(body)));
    if (!sameBytes(want, unb64url(raw.slice(dot + 1)))) return null;
    const claim = JSON.parse(new TextDecoder().decode(unb64url(body)));
    if (!claim.u || !claim.x || Date.now() > claim.x) return null;
    return String(claim.u).toLowerCase();
  } catch (_) {
    return null;
  }
}

// Secure everywhere the site actually runs; dropped only on localhost, where
// there is no HTTPS to be secure over and a Secure cookie would never come
// back. Production is HTTPS, so production always gets it.
function local(url) {
  try {
    const h = new URL(url).hostname;
    return h === "localhost" || h === "127.0.0.1" || h === "[::1]";
  } catch (_) {
    return false;
  }
}
export function setCookie(token, url) {
  return `${COOKIE}=${token}; Path=/; HttpOnly;${local(url) ? "" : " Secure;"} SameSite=Lax`;
}
export function clearCookie(url) {
  return `${COOKIE}=; Path=/; HttpOnly;${local(url) ? "" : " Secure;"} SameSite=Lax; Max-Age=0`;
}
