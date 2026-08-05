// Signing in to the Hirth Group: first name and password.
//
// Salted SHA-256, compared byte by byte to the end so how long it takes says
// nothing about how close you were. Its own roster and its own cookie; there
// is no password that works for everybody.

import { byUser, shape } from "../roster.js";
import { mint, setCookie } from "../session.js";

const J = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };

const b64bytes = (s) => {
  const bin = atob(String(s));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

function sameBytes(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

async function passwordOK(person, password) {
  if (!person || !person.salt || !person.hash || !password) return false;
  const bits = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(person.salt + ":" + String(password))
  );
  return sameBytes(new Uint8Array(bits), b64bytes(person.hash));
}

export async function onRequest({ request, env }) {
  if (request.method !== "POST") return no("Sign in by posting a name and password.", 405);

  let body = {};
  try {
    body = await request.json();
  } catch (_) {
    return no("Could not read that request.", 400);
  }

  const person = byUser(body.user);
  const ok = await passwordOK(person, body.password);
  // Identical wording either way, so a wrong password cannot be used to find
  // out which names exist.
  if (!person || !ok) return no("Wrong name or password.");

  return new Response(JSON.stringify({ ok: true, ...shape(person) }), {
    headers: { ...J, "Set-Cookie": setCookie(await mint(env, person.user), request.url) },
  });
}

function no(error, status) {
  return new Response(JSON.stringify({ ok: false, error }), { status: status || 401, headers: J });
}
