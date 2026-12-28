// barchata.com/sites and /sites/<city> — the directory of published BarChata Sites (Dec 28, 2026).
// Why: every venue site gets a crawlable link from barchata.com (the city pages link here, this links to each site),
// which is the cheapest real ranking help we can give a small business. Also serves ?format=json for the city pages.
// Reads the shell (nav, CSS, footer) that scripts/build-pages.py writes to api/_shell.html, so it always matches the site.
const fs = require("fs");
const path = require("path");

function cfg() {
  try {
    const src = fs.readFileSync(path.join(process.cwd(), "app", "config.js"), "utf8");
    return { url: process.env.SUPABASE_URL || (src.match(/url:\s*['"]([^'"]+)['"]/) || [])[1], key: process.env.SUPABASE_ANON_KEY || (src.match(/anonKey:\s*['"]([^'"]+)['"]/) || [])[1] };
  } catch { return { url: process.env.SUPABASE_URL, key: process.env.SUPABASE_ANON_KEY }; }
}
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const slugify = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const siteUrl = (s) => (s.custom_domain ? `https://${s.custom_domain}/` : `https://barchata.com/site/${s.slug}`);

async function list() {
  const { url, key } = cfg();
  try {
    const r = await fetch(`${url}/rest/v1/rpc/site_public_list`, { method: "POST", headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: "{}" });
    return r.ok ? (await r.json()) || [] : [];
  } catch (e) { console.error("sites dir", e && e.message); return []; }
}

module.exports = async (req, res) => {
  const q = new URL(req.url, "https://barchata.com").searchParams;
  const citySlug = slugify(q.get("city") || "");
  const all = (await list()).map((s) => ({ ...s, url: siteUrl(s), citySlug: slugify(s.city) }));
  const rows = citySlug ? all.filter((s) => s.citySlug === citySlug) : all;
  const cityName = citySlug ? (rows[0] && rows[0].city) || (q.get("city") || "").replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) : "";

  if (q.get("format") === "json") {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "public, s-maxage=600, stale-while-revalidate=3600");
    res.end(JSON.stringify({ sites: rows.slice(0, 60).map((s) => ({ name: s.name, city: s.city, category: s.category, image: s.image, url: s.url })) }));
    return;
  }

  let shell;
  try { shell = fs.readFileSync(path.join(process.cwd(), "api", "_shell.html"), "utf8"); } catch { res.statusCode = 500; res.end("shell missing"); return; }

  // City chips: every city with at least one site
  const byCity = new Map();
  for (const s of all) if (s.city) byCity.set(s.citySlug, { name: s.city, n: (byCity.get(s.citySlug) || { n: 0 }).n + 1 });
  const chips = [...byCity.entries()].sort((a, b) => b[1].n - a[1].n).map(([sl, c]) => `<a href="/sites/${sl}"${sl === citySlug ? ' class="on"' : ""}>${esc(c.name)} · ${c.n}</a>`).join("");

  const cards = rows.map((s) => `<a href="${esc(s.url)}"><div class="ph" style="${s.image ? `background-image:url('${esc(s.image)}')` : ""}"></div><div class="tx"><b>${esc(s.name)}</b><span>${esc([s.category, s.city, s.province].filter(Boolean).join(" · "))}</span></div></a>`).join("");
  const title = cityName ? `Bars, restaurants and shops in ${cityName} on BarChata` : "Businesses with their website on BarChata";
  const desc = cityName ? `${rows.length} ${cityName} business${rows.length === 1 ? "" : "es"} with a BarChata website: menu, hours, specials, photos and online ordering — all kept current from BarChata Biz.` : `${all.length} local businesses across Canada, the US, Mexico and Latin America with a website built on BarChata — menus, hours, specials and ordering, always current.`;
  const url = cityName ? `https://www.barchata.com/sites/${citySlug}` : "https://www.barchata.com/sites";
  const ld = { "@context": "https://schema.org", "@type": "CollectionPage", name: title, description: desc, url, isPartOf: { "@id": "https://www.barchata.com/#site" },
    mainEntity: { "@type": "ItemList", numberOfItems: rows.length, itemListElement: rows.slice(0, 100).map((s, i) => ({ "@type": "ListItem", position: i + 1, url: s.url, name: s.name })) } };
  const body = `<section><div class="wrap">
<div class="dir-cities"><a href="/sites"${citySlug ? "" : ' class="on"'}>All · ${all.length}</a>${chips}</div>
${rows.length ? `<div class="dir">${cards}</div>` : `<div class="dir-empty">No ${esc(cityName || "")} sites published yet. Be the first — every BarChata plan includes a website.</div>`}
</div></section>`;
  const html = shell.replace(/{{TITLE}}/g, esc(title)).replace(/{{DESC}}/g, esc(desc)).replace(/{{URL}}/g, esc(url)).replace("{{ROBOTS}}", rows.length ? "" : '<meta name="robots" content="noindex">')
    .replace("{{EYEBROW}}", cityName ? `BarChata Sites · ${esc(cityName)}` : "BarChata Sites").replace("{{H1}}", cityName ? `${esc(cityName)} places <em>with their site on BarChata.</em>` : "Local businesses <em>with their site on BarChata.</em>")
    .replace("{{LEAD}}", esc(desc)).replace("{{BODY}}", body).replace("{{LD}}", JSON.stringify(ld));
  res.statusCode = 200;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=600, stale-while-revalidate=3600");
  res.end(html);
};
