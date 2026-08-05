// The news behind the two news tiles.
//
// The browser never fetches a feed directly — a page on this domain cannot
// read news.google.com or espn.com over XHR, because neither sends us a CORS
// header, and pushing a third-party script into the page to get around that is
// how a news widget ends up reading everything else on the site. So the fetch
// happens here, server-side, and the page receives plain JSON from its own
// origin.
//
//   /api/news?feed=kings   Los Angeles Kings
//   /api/news?feed=nfl     the NFL
//
// Each feed has more than one source, tried in order until one answers with
// something parseable. A single publisher going down, rate-limiting the edge,
// or quietly changing a URL should cost the page some sources, not all of it.
//
// RSS is parsed with regular expressions on purpose: Workers have no DOM and
// no XML parser, and pulling one in for four fields would be the largest
// dependency on the site. This reads <item> blocks and takes title, link, date
// and description; anything it cannot read it drops.

const J = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };

const FEEDS = {
  kings: {
    title: "Los Angeles Kings",
    sources: [
      { name: "Google News", url: "https://news.google.com/rss/search?q=%22Los+Angeles+Kings%22+NHL&hl=en-US&gl=US&ceid=US:en" },
      { name: "ESPN NHL", url: "https://www.espn.com/espn/rss/nhl/news" },
      { name: "Yahoo NHL", url: "https://sports.yahoo.com/nhl/rss.xml" },
    ],
  },
  lakers: {
    title: "Los Angeles Lakers",
    sources: [
      { name: "Google News", url: "https://news.google.com/rss/search?q=%22Los+Angeles+Lakers%22+NBA&hl=en-US&gl=US&ceid=US:en" },
      { name: "ESPN NBA", url: "https://www.espn.com/espn/rss/nba/news" },
      { name: "Yahoo NBA", url: "https://sports.yahoo.com/nba/rss.xml" },
    ],
  },
  nfl: {
    title: "NFL",
    sources: [
      { name: "ESPN NFL", url: "https://www.espn.com/espn/rss/nfl/news" },
      { name: "Google News", url: "https://news.google.com/rss/search?q=NFL+football&hl=en-US&gl=US&ceid=US:en" },
      { name: "Yahoo NFL", url: "https://sports.yahoo.com/nfl/rss.xml" },
    ],
  },
};

// Ten minutes at the edge. Nobody needs a hockey headline to the second, and
// this keeps three people refreshing a page from hammering a publisher.
const EDGE_TTL = 600;

const ENTITIES = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  ldquo: "“", rdquo: "”", lsquo: "‘", rsquo: "’",
  mdash: "—", ndash: "–", hellip: "…", "#39": "'", "#8217": "’",
};

export function decode(s) {
  return String(s || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]*>/g, " ")
    .replace(/&#(\d+);/g, (_, n) => {
      const c = Number(n);
      return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : "";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+|#\d+);/gi, (m, n) => (n.toLowerCase() in ENTITIES ? ENTITIES[n.toLowerCase()] : m))
    .replace(/\s+/g, " ")
    .trim();
}

function tag(block, name) {
  const m = block.match(new RegExp("<" + name + "[^>]*>([\\s\\S]*?)<\\/" + name + ">", "i"));
  return m ? m[1] : "";
}

// Google News headlines arrive as "Headline - Publisher". Split that off so
// the publisher can be shown as a byline instead of trailing every title.
function splitByline(title) {
  const m = String(title).match(/^([\s\S]{12,})\s[-–—]\s([^-–—]{2,42})$/);
  return m ? { title: m[1].trim(), by: m[2].trim() } : { title: String(title), by: "" };
}

export function parseRSS(xml, sourceName) {
  const out = [];
  const blocks = String(xml || "").match(/<item[\s>][\s\S]*?<\/item>/gi) || [];
  for (const b of blocks) {
    const raw = decode(tag(b, "title"));
    if (!raw) continue;
    const { title, by } = splitByline(raw);
    let link = decode(tag(b, "link"));
    if (!link) {
      const m = b.match(/<link[^>]*href="([^"]+)"/i); // Atom-style
      if (m) link = m[1];
    }
    const when = decode(tag(b, "pubDate")) || decode(tag(b, "published")) || decode(tag(b, "updated"));
    const t = Date.parse(when);
    out.push({
      title,
      link,
      by: by || decode(tag(b, "source")) || "",
      source: sourceName,
      when: Number.isFinite(t) ? new Date(t).toISOString() : "",
    });
  }
  return out;
}

// Same story from two sources, or a publisher repeating itself, should appear
// once. Compared on a flattened title rather than the link, because the same
// headline arrives under different tracking URLs.
export function dedupe(items) {
  const seen = new Set();
  const out = [];
  for (const it of items) {
    const k = it.title.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 60);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(it);
  }
  return out;
}

async function pull(src) {
  const r = await fetch(src.url, {
    cf: { cacheTtl: EDGE_TTL, cacheEverything: true },
    headers: { "User-Agent": "Hirth/1.0 (+news reader)", Accept: "application/rss+xml, application/xml, text/xml, */*" },
  });
  if (!r.ok) throw new Error(src.name + " " + r.status);
  return parseRSS(await r.text(), src.name);
}

export async function onRequest({ request }) {
  const which = new URL(request.url).searchParams.get("feed") || "";
  const feed = FEEDS[which.toLowerCase()];
  if (!feed) return new Response(JSON.stringify({ error: "unknown feed" }), { status: 400, headers: J });

  const items = [];
  const tried = [];
  for (const src of feed.sources) {
    try {
      const got = await pull(src);
      tried.push({ source: src.name, items: got.length });
      items.push(...got);
      // One source that answered properly is enough for a full page; a second
      // is worth having, a third is noise.
      if (items.length >= 18) break;
    } catch (e) {
      tried.push({ source: src.name, error: String((e && e.message) || e).slice(0, 80) });
    }
  }

  const list = dedupe(items)
    .sort((a, b) => (b.when || "").localeCompare(a.when || ""))
    .slice(0, 24);

  if (!list.length) {
    return new Response(
      JSON.stringify({ feed: which, title: feed.title, items: [], sources: tried, error: "no source answered" }),
      { status: 502, headers: J }
    );
  }
  return new Response(
    JSON.stringify({ feed: which, title: feed.title, fetched: new Date().toISOString(), sources: tried, items: list }),
    { headers: J }
  );
}
