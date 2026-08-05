// Who is who, in the Hirth Group.
//
// Three people, three passwords, nothing shared. This roster stands alone:
// nobody on it can sign in to anything else served from this deploy, and
// nobody outside it can sign in here.
//
// PASSWORDS ARE NOT STORED HERE. What is stored is SHA-256 over a random
// per-person salt, so reading this file tells you nobody's password and there
// is no way back from a hash to the thing that made it. Changing a password
// means generating a new salt and hash — tools/make-password.mjs — not editing
// plain text in.
//
// Why a plain hash and not a slow one: the edge cannot afford 150,000 rounds
// of PBKDF2 inside a single request — the worker is killed mid-sign-in and the
// page reports that it cannot reach the server. A slow hash exists to make
// guessing a human-chosen password expensive; the salt still stops rainbow
// tables and stops two people with the same password from looking alike.
//
// These three passwords are curated rather than fully machine-generated —
// a first name, a word, and eight random characters from a 53-character
// alphabet. The random half alone is about 2^45 combinations, which is far
// past guessing over a network, but it is weaker than a fully random one. If
// this ever fronts anything more sensitive than news feeds and a dashboard,
// regenerate them with tools/make-password.mjs and drop the name part.

export const ROSTER = [
  { user: "danny", name: "Danny Heller", role: "Owner",
    salt: "HbCLGP1Qv+kIVwNbW83L+w==", hash: "VnuhqbwGGhr2RftEamKXN4Sylunt+ES6h7SpaPd9Pmo=" },
  { user: "ethan", name: "Ethan", role: "Partner",
    salt: "T3DVEv9kTEqWkn1CL6pySQ==", hash: "pzwDKvwKs/218JO+RjqgV/0ZPKPmCRAiLIT+pIIcpjE=" },
  { user: "alex", name: "Alex", role: "Partner",
    salt: "1gT72D9C1rH2g5Ewm+23Fw==", hash: "IgDV3wXKYXwcZlBFn8zwWVtWBKs3T2MGPEgdUgMwBXA=" },
];

export function byUser(name) {
  const u = String(name || "").trim().toLowerCase();
  if (!u) return null;
  return ROSTER.find((r) => r.user === u) || null;
}

// Everything public about a person. Never includes the salt or the hash.
export function shape(r) {
  return { user: r.user, name: r.name, role: r.role };
}

export function lookup(user) {
  const hit = byUser(user);
  return hit ? shape(hit) : null;
}
