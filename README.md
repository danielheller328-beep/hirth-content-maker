# The Hirth Group

A private suite for three people. Sign in at the front door and pick a tool.

There is no build step. The repository root is the site: Cloudflare Pages serves
it as-is and redeploys on every push to `main`.

## Deploying it

1. **Cloudflare Pages** — [dash.cloudflare.com](https://dash.cloudflare.com) →
   *Workers & Pages* → *Create* → *Pages* → *Connect to Git* → pick this
   repository. Framework preset **None**, build command **empty**, output
   directory **`/`**. Name the project **`hirth-group`** — the project name is
   the address, so this is the step that decides the URL:
   `https://hirth-group.pages.dev`.
2. **Set the signing secret.** That project → *Settings* → *Variables and
   Secrets* → add **`HIRTH_SESSION_SECRET`** as a *Secret*, 40+ random
   characters. Until it is set the code falls back to a constant that anybody
   who can read this repository can see.
3. Push. Every push redeploys, live in about a minute.

A custom domain, if you want one later, goes on the same project under *Custom
domains* — nothing in the code changes.

## Who signs in

Three people, three passwords, nothing shared:

| Username | Name         | Role    |
|----------|--------------|---------|
| `danny`  | Danny Heller | Owner   |
| `ethan`  | Ethan        | Partner |
| `alex`   | Alex         | Partner |

Only a random per-person salt and a SHA-256 hash live in this repository — the
passwords themselves cannot be read back out of it. To change one, or to add a
fourth person:

```bash
node tools/make-password.mjs ethan          # generates one and prints salt + hash
node tools/make-password.mjs ethan "TheirOwnChosenPassword"
```

Paste the printed `salt` / `hash` pair over that person's line in
[`functions/roster.js`](functions/roster.js) and push. Nothing is written for
you: the roster is a file somebody reads before it ships.

**How the session behaves.** It lasts two minutes, and every open page says
hello once a minute and has it re-issued — so a tab you are working in never
lapses, and a tab you close is dead within two. That is what "sign me in every
time" actually requires: a closed tab cannot tell the server anything, so the
session has to expire on its own rather than wait to be told.

On top of that, every page carries a tab guard. The browser tab that signed in
holds a mark in `sessionStorage`, which is per-tab — so a new tab, a new window,
a restarted browser or a restored session all land on the login page even with a
valid cookie.

## The four tools

| File | What it is |
|------|-----------|
| [`index.html`](index.html) | The launcher. |
| [`om-maker.html`](om-maker.html) | **OM Maker Pro.** The real tool, served from here — the whole thing, self-contained, nothing fetched from anywhere. |
| [`content-maker.html`](content-maker.html) | **Content Maker.** A fortnight of posts, drafted and dated, turning over on its own every two weeks. |
| [`system.html`](system.html) | **HIRTH AI.** The command desk: ask it out loud or type, Gmail and Google Calendar, live rates and weather, and the three news wires. |
| [`analytics.html`](analytics.html) | **Analytics** — the proof page. |

## The Content Maker

Six posts across fourteen days — two in the first week, four in the second,
never on a Sunday — each with a hook, a draft, a channel and a date.

The cycle is counted from a fixed Monday, so it turns over on its own: open it
on day fifteen and a new set is already there. Nothing is scheduled and nothing
is stored on a server. Edits stay in that browser and are dropped when the
fortnight ends, so last cycle's notes never bleed into the next one.

**The drafts are built from a rotating library of angles, not written by a
model.** That is deliberate: nothing on the page can invent a rent, a cap rate
or a closing — every specific is a `[bracket]` for a person to fill. *Different
angles* walks to the next set in the library rather than reshuffling, so it
never hands back what you just saw.

## HIRTH AI

Five circles. Two of them — CALENDAR and EMAIL — connect to Gmail, Outlook,
Google or Outlook Calendar and show what is actually in them. The other three
are wires: **LA KINGS**, **NFL** and **LA LAKERS**. Each shows how many stories
it is holding and the newest one; tapping it opens that story at the publisher.
The panels down the left carry the same stories as lists, and the bays along the
bottom repeat them.

There is no property manager, no vacancy tracker and no pricing desk on this
desk — the circles those used to occupy are the three wires.

Ask it in plain words, by voice or in the box: *kings*, *lakers*, *nfl*, *what's
the weather*, *the markets*, *what time is it*, *my schedule*, *inbox*. Anything
it cannot answer locally goes to `/api/ask` — which this project does not have a
model bound to, so it says so and stays on the local core rather than pretending.

## The news feeds

The wires read [`functions/api/news.js`](functions/api/news.js):

- `GET /api/news?feed=kings`
- `GET /api/news?feed=lakers`
- `GET /api/news?feed=nfl`

The fetch happens on the server, not in the browser. No publisher sends us a
CORS header, and dropping a third-party script into the page to get around that
would let somebody else's code read everything else on the page. The endpoint
returns plain JSON from our own origin.

Each feed has three sources tried in order (Google News, ESPN, Yahoo), so one
publisher going down or rate-limiting the edge costs the page some headlines
rather than all of them. Responses are cached ten minutes at the edge, deduped
on the headline, and sorted newest first. Pages refresh themselves every five
minutes and whenever you come back to the tab.

## The analytics page

Everything on it — the four headline numbers, the change against the months
before the rebuild, all four charts and the table — is read from
[`analytics.json`](analytics.json). The page works nothing out for itself, so
the numbers can never drift from the file.

**That file currently holds sample figures, not measured traffic.** The page
prints a banner saying so for as long as `"source"` is anything other than
`"live"`. To make it real:

1. Export monthly figures into `rows` — one object per month with `visitors`,
   `returningPct`, `avgSeconds`, `bouncePct` and `pagesPerSession`.
2. Set `"redesignMonth"` to the month the new site went live; the dashed marker
   and every "before the rebuild" comparison key off it.
3. Set `"source": "live"`. The banner disappears. Nothing else changes.

A proof page that quietly invents its own proof is worth less than no page at
all, which is why the banner is wired to the data rather than left to be
remembered.

## What is where

```
index.html        the launcher
login.html        the front door
om-maker.html     content-maker.html     system.html     analytics.html
analytics.json    the only data the analytics page reads
_headers          cache rules — HTML and JSON always revalidate
functions/
  _middleware.js  the gate on every request
  roster.js       who can sign in (salts and hashes, never passwords)
  session.js      the signed cookie
  api/
    login.js  me.js  logout.js     sign in, who am I, sign out
    news.js                        the RSS reader behind both news pages
tools/
  make-password.mjs                rotate a password
```
