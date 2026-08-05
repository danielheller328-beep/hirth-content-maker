// The gate on the whole site.
//
// Nothing here is public. Every request that is not the login page or the two
// endpoints it needs is answered only for somebody holding a valid session, and
// everything else is sent to the front door.
//
// One person, one password — see functions/roster.js. There is no shared
// password, so somebody leaving changes one line and affects nobody else.

import { read } from "./session.js";

// Pages serves login.html at /login and redirects /login.html there, so the
// open list has to be about the page and not about one spelling of it —
// otherwise the redirect to the login page is itself unauthenticated, gets
// redirected to the login page, and the browser gives up after twenty hops.
const LOGIN_PAGE = "/login";

function normalize(p) {
  p = String(p || "/");
  if (p.length > 1 && p.endsWith("/")) p = p.slice(0, -1);
  if (p.endsWith(".html")) p = p.slice(0, -5);
  return p.toLowerCase() || "/";
}

// Reachable without being signed in: the login page itself and the endpoints it
// needs. Nothing else. Compared after normalizing, so /login, /login.html and
// /Login/ are all the same door.
const OPEN = new Set(["/login", "/api/login", "/api/logout", "/api/me", "/favicon.ico"]);

// The login page has to be able to show the logo before anybody has signed in.
// Branding is not a secret, and gating it left the front door with a broken
// image on it.
function isPublicAsset(p) {
  return /^\/assets\//i.test(p);
}

// The build output directory is the repository root, so in principle every file
// in it is addressable. session.js holds the fallback signing secret and
// roster.js holds the salts — neither should ever be served as a file to
// anybody, signed in or not. Refused before anything else is considered.
function isSource(p) {
  return /^\/(functions|tools|\.github)\//i.test(p);
}

export async function onRequest(context) {
  const { request, next, env } = context;
  const path = new URL(request.url).pathname;

  if (isSource(path)) return json({ error: "not found" }, 404);

  const here = normalize(path);
  if (OPEN.has(here) || isPublicAsset(path)) return next();

  const user = await read(request, env);
  if (user) {
    const req = new Request(request);
    req.headers.set("x-hirth-user", user);
    return next(req);
  }

  // A page request gets the login page; anything else gets a plain refusal, so
  // a fetch never quietly receives HTML where it expected JSON.
  const wantsPage = (request.headers.get("Accept") || "").includes("text/html");
  if (!wantsPage) return json({ error: "not signed in" }, 401);
  const to = new URL(LOGIN_PAGE, request.url);
  // Nothing to come back to if they were already heading for the front door.
  if (here !== "/") to.searchParams.set("next", path);
  return Response.redirect(to.toString(), 302);
}

function json(o, status) {
  return new Response(JSON.stringify(o), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}
