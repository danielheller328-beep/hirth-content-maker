// Changing somebody's password, or adding a person.
//
//   node tools/make-password.mjs alekos
//   node tools/make-password.mjs alekos "TheirOwnChosenPassword"
//
// Prints a fresh salt and hash to paste over that person's line in
// functions/roster.js, and — if it generated one — the password to hand them.
// Nothing is written for you on purpose: the roster is a file somebody reads
// before it ships, not something a script edits behind your back.

import { webcrypto as crypto } from "node:crypto";

// No O/0, no I/l/1, so nobody mistypes it off a piece of paper.
const ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";

function generate() {
  const b = new Uint8Array(12);
  crypto.getRandomValues(b);
  const s = [...b].map((x) => ALPHABET[x % ALPHABET.length]).join("");
  return s.slice(0, 4) + "-" + s.slice(4, 8) + "-" + s.slice(8, 12);
}

// Salted SHA-256, matching functions/api/login.js. See the note in roster.js
// for why this is not a slow hash — the short version is that the edge cannot
// afford one, and against a random twelve-character password it buys nothing.
async function hash(password, salt) {
  const bits = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(salt + ":" + password));
  return Buffer.from(new Uint8Array(bits)).toString("base64");
}

// The fast hash is only safe because the password is random. A short or
// guessable one here would quietly undo that, so it is refused rather than
// hashed.
function tooWeak(p) {
  if (p.length < 12) return "shorter than twelve characters";
  const kinds = [/[a-z]/, /[A-Z]/, /[0-9]/].filter((re) => re.test(p)).length;
  if (kinds < 3) return "needs lower case, upper case and digits";
  if (/^[a-zA-Z]+$/.test(p) || /(.)\1\1/.test(p)) return "looks like a word, not a random string";
  return null;
}

const who = process.argv[2] || "someone";
const given = process.argv[3];
const password = given || generate();

if (given) {
  const why = tooWeak(given);
  if (why) {
    console.error(`\n  Refused: that password is ${why}.`);
    console.error(`  Run it without a password and use the generated one.\n`);
    process.exit(1);
  }
}

const saltBytes = new Uint8Array(16);
crypto.getRandomValues(saltBytes);
const salt = Buffer.from(saltBytes).toString("base64");

console.log(`\n  ${who}\n`);
console.log(`  password   ${password}${given ? "  (the one you supplied)" : "  (generated — hand this over, it is not recoverable)"}`);
console.log(`\n  paste into functions/roster.js:\n`);
console.log(`    salt: ${JSON.stringify(salt)}, hash: ${JSON.stringify(await hash(password, salt))} },\n`);
