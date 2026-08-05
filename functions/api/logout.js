// Ending a Hirth Group session. Clears only the Hirth cookie; no other system
// on this deploy is touched.

import { clearCookie } from "../session.js";

export async function onRequest({ request }) {
  return new Response(JSON.stringify({ ok: true }), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Set-Cookie": clearCookie(request && request.url),
    },
  });
}
