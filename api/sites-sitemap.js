// barchata.com/sitemap-sites.xml — every published BarChata Site, so Google finds them without each owner submitting
// anything (Dec 28, 2026). Reads the publishable key the same way api/site.js does.
const fs = require("fs");
const path = require("path");

function cfg() {
  try {
    const src = fs.readFileSync(path.join(process.cwd(), "app", "config.js"), "utf8");
    const url = (src.match(/url:\s*['"]([^'"]+)['"]/) || [])[1];
    const key = (src.match(/anonKey:\s*['"]([^'"]+)['"]/) || [])[1];
    return { url: process.env.SUPABASE_URL || url, key: process.env.SUPABASE_ANON_KEY || key };
  } catch { return { url: process.env.SUPABASE_URL, key: process.env.SUPABASE_ANON_KEY }; }
}
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

module.exports = async (req, res) => {
  const { url, key } = cfg();
  let rows = [];
  try {
    const r = await fetch(`${url}/rest/v1/rpc/site_public_list`, { method: "POST", headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: "{}" });
    if (r.ok) rows = (await r.json()) || [];
  } catch (e) { console.error("sites sitemap", e && e.message); }
  const body = rows.map((s) => `  <url><loc>${esc(s.custom_domain ? `https://${s.custom_domain}/` : `https://barchata.com/site/${s.slug}`)}</loc>${s.updated_at ? `<lastmod>${esc(String(s.updated_at).slice(0, 10))}</lastmod>` : ""}<changefreq>weekly</changefreq><priority>0.7</priority></url>`).join("\n");
  res.statusCode = 200;
  res.setHeader("Content-Type", "application/xml; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
  res.end(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`);
};
