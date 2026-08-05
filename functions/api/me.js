// Who is signed in to HIRTH, according to the server.
//
// Every Hirth page asks this first, then once a minute after that. The answer
// is also the heartbeat: each reply re-issues the cookie, so an open tab stays
// alive and a closed one lapses within two minutes.

import { read, mint, setCookie } from "../session.js";
import { lookup } from "../roster.js";

const J = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };

export async function onRequest({ request, env }) {
  const user = await read(request, env);
  const who = user ? lookup(user) : null;
  if (!who) {
    return new Response(JSON.stringify({ signedIn: false }), { status: 200, headers: J });
  }
  return new Response(JSON.stringify({ signedIn: true, ...who }), {
    headers: { ...J, "Set-Cookie": setCookie(await mint(env, who.user), request.url) },
  });
}
