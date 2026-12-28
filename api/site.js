// BarChata Sites — renders a venue's website from what it keeps in Biz.
// Routes: barchata.com/site/<slug> (vercel.json), <slug>.barchata.com and a venue's own domain (middleware.js) → this function.
// Data: one call to the site_public RPC (published sites only, or a draft with its preview token).
// Output: static HTML, cached at the edge for a minute, so a venue's hours or menu change shows within a minute.
const fs = require("fs");
const path = require("path");

const SUPABASE_URL = "https://gsnxtstesvysesgbxnwr.supabase.co";
let ANON = process.env.SUPABASE_ANON_KEY || "";
if (!ANON) {
  // The publishable key is public by design (the guest web app ships it); read it from the same file so there is one copy.
  try {
    const cfg = fs.readFileSync(path.join(__dirname, "..", "app", "config.js"), "utf8");
    const m = cfg.match(/anonKey:\s*'([^']+)'/);
    if (m) ANON = m[1];
  } catch { /* handled below */ }
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = (n) => (n == null || isNaN(Number(n)) ? "" : "$" + Number(n).toFixed(Number(n) % 1 ? 2 : 0));
const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const DAY_SHORT = { monday: "Mon", tuesday: "Tue", wednesday: "Wed", thursday: "Thu", friday: "Fri", saturday: "Sat", sunday: "Sun" };
const DAY_ABBR = { monday: "Mo", tuesday: "Tu", wednesday: "We", thursday: "Th", friday: "Fr", saturday: "Sa", sunday: "Su" };

const ICON = {
  pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>',
  phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.6a2 2 0 0 1-.5 2.1L8.1 9.7a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.8.3 1.7.6 2.6.7a2 2 0 0 1 1.9 2Z"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>',
};
function h12(t) {
  if (!t) return "";
  const [H, M] = String(t).split(":").map(Number);
  if (isNaN(H)) return t;
  const ap = H >= 12 ? "pm" : "am", h = H % 12 || 12;
  return M ? `${h}:${String(M).padStart(2, "0")} ${ap}` : `${h} ${ap}`;
}
function hoursRows(hours) {
  if (!hours || typeof hours !== "object") return [];
  return DAYS.map((d) => {
    const x = hours[d] || {};
    const closed = x.closed === true || (!x.open && !x.close);
    return { day: DAY_SHORT[d], key: d, text: closed ? "Closed" : `${h12(x.open)} – ${h12(x.close)}`, closed, open: x.open, close: x.close };
  });
}
function schemaHours(hours) {
  return hoursRows(hours).filter((r) => !r.closed && r.open && r.close).map((r) => ({
    "@type": "OpeningHoursSpecification", dayOfWeek: r.key[0].toUpperCase() + r.key.slice(1), opens: r.open, closes: r.close,
  }));
}
const NUM_DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
function specialDays(days) {
  if (!Array.isArray(days) || !days.length || days.length === 7) return "Every day";
  const names = days.map((d) => (typeof d === "number" || /^\d$/.test(String(d))) ? NUM_DAY[Number(d) % 7] : (DAY_ABBR[String(d).toLowerCase()] || String(d).slice(0, 3)));
  if (names.length === 5 && !names.includes("Sat") && !names.includes("Sun")) return "Weekdays";
  if (names.length === 2 && names.includes("Sat") && names.includes("Sun")) return "Weekends";
  return names.join(" · ");
}
function stars(n) {
  const r = Math.round(Number(n) || 0);
  return "★★★★★".slice(0, r) + "☆☆☆☆☆".slice(0, 5 - r);
}
function openNow(hours, tz) {
  try {
    const now = new Date();
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz || "America/Toronto", weekday: "long", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(now);
    const wd = parts.find((p) => p.type === "weekday").value.toLowerCase();
    const hh = Number(parts.find((p) => p.type === "hour").value), mm = Number(parts.find((p) => p.type === "minute").value);
    const x = hours && hours[wd];
    if (!x || x.closed || !x.open || !x.close) return null;
    const cur = hh * 60 + mm, [oh, om] = x.open.split(":").map(Number), [ch, cm] = x.close.split(":").map(Number);
    const o = oh * 60 + om, c = ch * 60 + cm;
    const isOpen = c > o ? cur >= o && cur < c : cur >= o || cur < c; // past midnight
    return { isOpen, close: h12(x.close), open: h12(x.open) };
  } catch { return null; }
}

function cssFor(night, accent) {
  return `
:root{--accent:${accent};--onaccent:#fff;--bg:#FBFAF7;--bg2:#FFFFFF;--bg3:#F2EFE9;--text:#121212;--muted:rgba(18,18,18,.62);--line:rgba(0,0,0,.09);--shadow:rgba(0,0,0,.14);color-scheme:light}
[data-mode="dark"]{--bg:#0C0C0C;--bg2:#141414;--bg3:#1B1B1B;--text:#F5F3EE;--muted:rgba(245,243,238,.66);--line:rgba(255,255,255,.1);--shadow:rgba(0,0,0,.5);color-scheme:dark}
[data-mode="dark"] .map iframe{filter:invert(.92) hue-rotate(180deg) saturate(.7)}
.tg{display:inline-flex;align-items:center;justify-content:center;width:38px;height:38px;border-radius:10px;border:1px solid var(--line);background:var(--bg2);color:var(--text);cursor:pointer}.tg svg{width:17px;height:17px}.tg .sun{display:none}[data-mode="dark"] .tg .sun{display:block}[data-mode="dark"] .tg .moon{display:none}
.nav .right{display:flex;align-items:center;gap:10px}
.facts{display:flex;flex-wrap:wrap;gap:6px 18px;font-size:14.5px;color:${night ? "rgba(255,255,255,.72)" : "var(--muted)"};margin-top:22px}.facts span,.facts a{display:inline-flex;align-items:center;gap:7px}.facts a:hover{text-decoration:underline}.facts svg{width:15px;height:15px;opacity:.8}
.bar{display:none}
*{box-sizing:border-box;margin:0;padding:0}html{scroll-behavior:smooth}
body{font-family:'DM Sans',system-ui,sans-serif;background:var(--bg);color:var(--text);line-height:1.55;-webkit-font-smoothing:antialiased}
a{color:inherit;text-decoration:none}img{display:block;max-width:100%}
.wrap{max-width:1080px;margin:0 auto;padding:0 22px}
h1,h2,h3{letter-spacing:-.02em;line-height:1.1}${night ? "" : "h1,h2{font-family:'Fraunces',Georgia,serif;font-weight:600;letter-spacing:-.01em}"}
.nav{position:sticky;top:0;z-index:20;background:color-mix(in srgb,var(--bg) 82%,transparent);backdrop-filter:blur(14px);border-bottom:1px solid var(--line)}
.nav .wrap{display:flex;align-items:center;justify-content:space-between;gap:16px;height:64px}
.brand{display:flex;align-items:center;gap:10px;font-weight:700;font-size:18px}.brand img{width:34px;height:34px;border-radius:9px;object-fit:cover}
.links{display:flex;gap:20px;font-size:14.5px;color:var(--muted)}.links a:hover{color:var(--text)}
.nav .btn{padding:9px 14px;font-size:14px}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;font-weight:700;font-size:15px;border-radius:12px;padding:13px 20px;border:1px solid transparent;transition:transform .15s,opacity .15s;white-space:nowrap}
.btn:hover{transform:translateY(-1px)}.btn.p{background:var(--accent);color:var(--onaccent)}.btn.g{background:var(--bg2);border-color:var(--line);color:var(--text)}
.hero{position:relative;overflow:hidden}
${night ? `.hero{min-height:min(88vh,780px);display:flex;align-items:flex-end;color:#fff}
.hero .bg{position:absolute;inset:0;background:#000 center/cover no-repeat}.hero .bg:after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.35) 0%,rgba(0,0,0,.15) 30%,rgba(0,0,0,.55) 62%,rgba(0,0,0,.92) 100%),linear-gradient(90deg,rgba(0,0,0,.45),rgba(0,0,0,0) 60%)}
.hero .wrap{position:relative;padding-top:150px;padding-bottom:64px;width:100%}
.hero .eyebrow{color:#fff;opacity:.85}
.hero h1{font-size:clamp(42px,7.4vw,86px);font-weight:800;max-width:13ch;text-shadow:0 2px 24px rgba(0,0,0,.35)}.hero p{font-size:clamp(17px,2vw,21px);color:rgba(255,255,255,.82);max-width:52ch;margin:16px 0 28px}
.hero .btn.g{background:rgba(255,255,255,.12);border-color:rgba(255,255,255,.22);color:#fff;backdrop-filter:blur(8px)}`
: `.hero{background:radial-gradient(900px 520px at 80% 0%,color-mix(in srgb,var(--accent) 12%,transparent),transparent 70%)}
.hero .wrap{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.08fr);gap:56px;align-items:center;padding-top:56px;padding-bottom:64px;min-height:min(78vh,640px)}
.hero h1{font-size:clamp(40px,6.2vw,76px);max-width:12ch}.hero p{font-size:clamp(17px,2vw,20px);color:var(--muted);max-width:46ch;margin:16px 0 26px}
.hero .img{aspect-ratio:4/3;border-radius:28px;background:var(--bg3) center/cover no-repeat;box-shadow:0 30px 80px var(--shadow);position:relative}
.hero .img:after{content:"";position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 0 1px rgba(255,255,255,.18)}
@media(max-width:820px){.hero .wrap{grid-template-columns:1fr;gap:26px;padding-top:28px;min-height:0}.hero .img{order:-1;aspect-ratio:16/10}}`}
.eyebrow{display:inline-flex;align-items:center;gap:8px;font-size:12.5px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--accent);margin-bottom:14px}
.open{display:inline-flex;align-items:center;gap:8px;font-size:14px;font-weight:600;padding:7px 12px;border-radius:999px;background:${night ? "rgba(255,255,255,.12)" : "var(--bg3)"};margin-bottom:18px}
.open i{width:8px;height:8px;border-radius:50%;background:#22C55E}.open.closed i{background:#EF4444}
.ctas{display:flex;gap:10px;flex-wrap:wrap}
section{padding:72px 0}section.alt{background:var(--bg2)}
h2{font-size:clamp(28px,4vw,42px);margin-bottom:10px}.sub{color:var(--muted);font-size:17px;max-width:60ch;margin-bottom:34px}
.offers{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:14px;margin-top:24px}
.of{display:block;border:1px solid var(--line);border-radius:18px;overflow:hidden;background:var(--bg2);transition:transform .15s}.of:hover{transform:translateY(-2px)}.of .ph{aspect-ratio:16/9;background:var(--bg3) center/cover no-repeat}.of .tx{padding:16px 18px}.of small{display:inline-block;background:var(--accent);color:var(--onaccent);font-weight:800;font-size:12px;padding:4px 9px;border-radius:8px;margin-bottom:10px}.of b{display:block;font-size:18px;line-height:1.25}.of span{display:block;color:var(--muted);font-size:13.5px;margin-top:6px}
.specials{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px;margin-top:24px}
.specials:has(.sp:only-child){grid-template-columns:minmax(0,640px)}
.sp{display:grid;grid-template-columns:auto minmax(0,1fr);gap:16px;align-items:start;background:var(--bg);border:1px solid var(--line);border-radius:18px;padding:18px 20px}
.sp .day{display:grid;place-items:center;min-width:64px;padding:10px 8px;border-radius:12px;background:var(--accent);color:var(--onaccent);font-weight:800;font-size:12px;letter-spacing:.08em;text-transform:uppercase;text-align:center;line-height:1.2}
.sp b{font-size:18px;display:block;margin-bottom:4px;line-height:1.25}.sp small{display:block;color:var(--muted);font-weight:600;font-size:12.5px;margin-bottom:6px}.sp p{color:var(--muted);font-size:15px}
.featured{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin-bottom:34px}
.fi{border-radius:18px;overflow:hidden;background:var(--bg2);border:1px solid var(--line)}.fi img{aspect-ratio:4/3;width:100%;object-fit:cover}.fi div{padding:14px 16px;display:flex;justify-content:space-between;gap:10px;font-weight:600}.fi span{color:var(--accent)}
.menu{columns:3 300px;column-gap:48px;column-fill:balance}.cat{margin:0 0 36px}.cat h3{break-after:avoid;-webkit-column-break-after:avoid}.it{break-inside:avoid;-webkit-column-break-inside:avoid}
.cat h3{font-size:14px;letter-spacing:.14em;text-transform:uppercase;color:var(--accent);padding-bottom:10px;border-bottom:1px solid var(--line);margin-bottom:6px}
.it{display:grid;grid-template-columns:1fr auto;gap:4px 16px;padding:12px 0;border-bottom:1px dashed var(--line)}.it:last-child{border-bottom:0}
.it b{font-weight:600;font-size:16px}.it em{font-style:normal;font-weight:700;white-space:nowrap}.it p{grid-column:1 / -1;color:var(--muted);font-size:14px;margin-top:-2px}
.gallery{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}.gallery img{aspect-ratio:1;object-fit:cover;border-radius:14px;width:100%}.gallery img:first-child{grid-column:span 2;grid-row:span 2}
.reviews{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px}
.rv{background:var(--bg2);border:1px solid var(--line);border-radius:18px;padding:22px}.rv .st{color:var(--accent);letter-spacing:2px;font-size:14px;margin-bottom:10px}.rv p{font-size:15.5px;margin-bottom:12px}.rv small{color:var(--muted)}
.rating{display:flex;align-items:center;gap:12px;margin-bottom:28px}.rating b{font-size:40px;letter-spacing:-.03em;line-height:1}.rating .st{color:var(--accent);letter-spacing:2px}.rating small{color:var(--muted);display:block}
.events{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px}.ev{background:var(--bg2);border:1px solid var(--line);border-radius:18px;overflow:hidden}.ev img{aspect-ratio:16/9;object-fit:cover;width:100%}.ev div{padding:16px 18px}.ev small{color:var(--accent);font-weight:700;letter-spacing:.06em;text-transform:uppercase;font-size:12px}.ev b{display:block;font-size:17px;margin:4px 0 6px}.ev p{color:var(--muted);font-size:14.5px}
.visit{display:grid;grid-template-columns:1fr 1fr;gap:40px;align-items:start}.hours{display:grid;gap:0}.hours div{display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--line);font-size:15.5px}.hours div.today{font-weight:700;color:var(--accent)}.hours span{color:var(--muted)}.hours .today span{color:inherit}
.info p{margin-bottom:10px;font-size:16px}.info a{border-bottom:1px solid var(--line)}.map{aspect-ratio:4/3;border-radius:18px;overflow:hidden;border:1px solid var(--line);background:var(--bg3)}.map iframe{width:100%;height:100%;border:0}
.faq{margin-top:24px;border-top:1px solid var(--line)}.faq details{border-bottom:1px solid var(--line)}.faq summary{cursor:pointer;list-style:none;padding:16px 0;font-weight:600;font-size:16.5px;display:flex;justify-content:space-between;gap:16px}.faq summary::-webkit-details-marker{display:none}.faq summary:after{content:"+";color:var(--accent);font-weight:700;font-size:20px;line-height:1}.faq details[open] summary:after{content:"–"}.faq p{color:var(--muted);padding:0 0 16px;font-size:15.5px;max-width:64ch}
footer{border-top:1px solid var(--line);padding:34px 0;color:var(--muted);font-size:14px}footer .wrap{display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;align-items:center}
footer .pw{display:inline-flex;align-items:center;gap:8px;color:var(--muted)}footer .pw img{width:18px;height:18px}footer .pw b{color:var(--text)}
.preview{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);background:#F27D26;color:#fff;font-weight:700;font-size:13px;padding:8px 14px;border-radius:999px;z-index:30;box-shadow:0 10px 30px rgba(0,0,0,.3)}
@media(max-width:820px){.links{display:none}.nav .right .btn{display:none}.featured{grid-template-columns:1fr}.gallery{grid-template-columns:repeat(2,1fr)}.visit{grid-template-columns:1fr}section{padding:52px 0}
.bar{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:8px;position:fixed;left:0;right:0;bottom:0;z-index:25;padding:10px 12px calc(10px + env(safe-area-inset-bottom));background:color-mix(in srgb,var(--bg) 88%,transparent);backdrop-filter:blur(14px);border-top:1px solid var(--line)}.bar .btn{padding:12px 10px;font-size:14px}body.hasbar{padding-bottom:76px}.preview{bottom:84px}}
`;
}

function render(d, { canonical, preview }) {
  const v = d.venue, s = d.site, c = s.content || {}, th = s.theme || {}, on = Object.assign({ menu: true, specials: true, gallery: true, reviews: true, events: true, order: true, join: true, hours: true, map: true }, s.sections || {});
  const night = s.template !== "daylight";
  const accent = /^#[0-9a-f]{6}$/i.test(th.accent || "") ? th.accent : (v.brand_color && /^#[0-9a-f]{6}$/i.test(v.brand_color) ? v.brand_color : "#F27D26");
  // Dec 28, 2026: the owner picks the default look (Biz → Website → Look); visitors can switch light/dark from the nav and
  // the choice is remembered on their device. "auto" follows the visitor's system setting.
  const mode = th.mode === "light" || th.mode === "dark" ? th.mode : night ? "dark" : "light";
  const autoMode = th.mode === "auto";
  const country = v.country === "US" ? "US" : v.country === "MX" ? "MX" : "CA";
  const todayRow = (() => { try { const k = new Intl.DateTimeFormat("en-CA", { timeZone: v.timezone || "America/Toronto", weekday: "long" }).format(new Date()).toLowerCase(); return hoursRows(v.hours).find((r) => r.key === k) || null; } catch { return null; } })();
  const name = v.name || "Our place";
  const tagline = c.tagline || v.tagline || "";
  const about = c.about || v.description || "";
  const hero = c.hero_image || v.cover_image || (d.gallery[0] && d.gallery[0].url) || "";
  const place = [v.address, v.city, v.province].filter(Boolean).filter((part, i, arr) => !arr.slice(0, i).some((prev) => String(prev).toLowerCase().includes(String(part).toLowerCase()))).join(", ");
  const mapsQ = encodeURIComponent([name, v.address, v.city, v.province].filter(Boolean).join(", "));
  const tel = (v.phone || "").replace(/[^\d+]/g, "");
  const o = openNow(v.hours, v.timezone);
  const facts = [place || "", v.phone || "", todayRow ? (todayRow.closed ? "Closed today" : `Today ${todayRow.text}`) : ""].filter(Boolean);
  const title = c.seo_title || `${name} — ${[v.category, v.city].filter(Boolean).join(" in ") || "Menu, hours and rewards"}`;
  const desc = c.seo_description || (tagline ? `${tagline} ` : "") + (about ? about.slice(0, 150) : `${name}${v.city ? " in " + v.city : ""}. Menu, hours, specials and rewards.`);
  const featured = d.menu.flatMap((cat) => (cat.items || []).filter((i) => i.is_featured && i.image_url)).slice(0, 3);
  // Dec 28, 2026: "what Google reads" — search phrases and FAQs written in Biz (Website → Words → Write it for me).
  const keywords = String(c.keywords || "").split(",").map((k) => k.trim()).filter(Boolean).slice(0, 12);
  let faq = [];
  try { faq = (JSON.parse(c.faq || "[]") || []).filter((f) => f && f.q && f.a).slice(0, 8); } catch { faq = []; }

  const ctas = [];
  if (on.order && d.links.order) ctas.push(`<a class="btn p" href="${esc(d.links.order)}">Order online</a>`);
  if (on.join && d.links.join) ctas.push(`<a class="btn ${ctas.length ? "g" : "p"}" href="${esc(d.links.join)}">Join rewards</a>`);
  if (c.cta_url && c.cta_label) ctas.push(`<a class="btn g" href="${esc(c.cta_url)}">${esc(c.cta_label)}</a>`);
  if (tel) ctas.push(`<a class="btn g" href="tel:${esc(tel)}">Call</a>`);
  if (place && on.map) ctas.push(`<a class="btn g" href="https://www.google.com/maps/search/?api=1&query=${mapsQ}" target="_blank" rel="noopener">Directions</a>`);

  // Phone: a fixed bar with the three things a guest actually does on a phone.
  const bar = [];
  if (on.order && d.links.order) bar.push(`<a class="btn p" href="${esc(d.links.order)}">Order</a>`);
  if (tel) bar.push(`<a class="btn g" href="tel:${esc(tel)}">Call</a>`);
  if (place && on.map) bar.push(`<a class="btn g" href="https://www.google.com/maps/search/?api=1&query=${mapsQ}" target="_blank" rel="noopener">Directions</a>`);

  const nav = [Array.isArray(d.offers) && d.offers.length && ["#offers", "Offers"], on.menu && d.menu.length && ["#menu", "Menu"], on.specials && d.specials.length && ["#specials", "Specials"], on.events && d.events.length && ["#events", "Events"],
    on.gallery && d.gallery.length && ["#gallery", "Photos"], on.reviews && d.reviews.length && ["#reviews", "Reviews"], faq.length && ["#faq", "FAQ"], on.hours && ["#visit", "Visit"]].filter(Boolean);

  const ld = {
    "@context": "https://schema.org",
    "@type": /restaurant|bar|pub|cafe|café|bistro|grill|kitchen|pizza|sushi|taco|brew/i.test(`${v.category} ${v.business_type}`) ? (/bar|pub|brew|lounge|club/i.test(`${v.category} ${v.business_type}`) ? "BarOrPub" : "Restaurant") : "LocalBusiness",
    name, url: canonical, image: hero || undefined, telephone: v.phone || undefined, description: desc,
    address: place ? { "@type": "PostalAddress", streetAddress: v.address || undefined, addressLocality: v.city || undefined, addressRegion: v.province || undefined, postalCode: v.postal_code || undefined, addressCountry: v.country || undefined } : undefined,
    geo: v.lat && v.lng ? { "@type": "GeoCoordinates", latitude: v.lat, longitude: v.lng } : undefined,
    openingHoursSpecification: schemaHours(v.hours),
    aggregateRating: v.rating && v.review_count ? { "@type": "AggregateRating", ratingValue: v.rating, reviewCount: v.review_count } : undefined,
    sameAs: [v.instagram_url, v.website].filter(Boolean),
    keywords: keywords.length ? keywords.join(", ") : undefined,
    servesCuisine: v.cuisine || undefined,
    priceRange: v.price_range || undefined,
    menu: on.menu && d.menu.length ? `${canonical}#menu` : undefined,
    potentialAction: on.order && d.links.order ? { "@type": "OrderAction", target: d.links.order, deliveryMethod: "http://purl.org/goodrelations/v1#DeliveryModePickUp" } : undefined,
    hasMenu: on.menu && d.menu.length ? { "@type": "Menu", hasMenuSection: d.menu.map((cat) => ({ "@type": "MenuSection", name: cat.name, hasMenuItem: (cat.items || []).map((i) => ({ "@type": "MenuItem", name: i.name, description: i.description || undefined, offers: i.price != null ? { "@type": "Offer", price: i.price, priceCurrency: v.country === "US" ? "USD" : v.country === "MX" ? "MXN" : "CAD" } : undefined })) })) } : undefined,
  };

  const css = cssFor(night, accent);

  const offers = Array.isArray(d.offers) ? d.offers : [];
  const base = (canonical || "").replace(/\/$/, "");
  const offersHtml = offers.length ? `<section id="offers"><div class="wrap"><span class="eyebrow">Right now</span><h2>Offers</h2><div class="offers">${offers.map((p) => `<a class="of" href="${esc(base)}/p/${esc(p.slug)}">${p.image_url ? `<div class="ph" style="background-image:url('${esc(p.image_url)}')"></div>` : ""}<div class="tx">${p.offer ? `<small>${esc(p.offer)}</small>` : ""}<b>${esc(p.headline || p.title)}</b>${p.ends_at ? `<span>Ends ${esc(new Date(p.ends_at).toLocaleDateString("en-CA", { timeZone: v.timezone || "America/Toronto", month: "short", day: "numeric" }))}</span>` : `<span>See the offer →</span>`}</div></a>`).join("")}</div></div></section>` : "";
  const specialsHtml = on.specials && d.specials.length ? `<section id="specials" class="alt"><div class="wrap"><span class="eyebrow">This week</span><h2>Specials</h2><div class="specials">${d.specials.map((sp) => `<div class="sp"><span class="day">${esc(specialDays(sp.days))}</span><div>${sp.time_start ? `<small>${esc(h12(sp.time_start))}${sp.time_end ? "–" + esc(h12(sp.time_end)) : ""}</small>` : ""}<b>${esc(sp.title)}</b>${sp.description ? `<p>${esc(sp.description)}</p>` : ""}</div></div>`).join("")}</div></div></section>` : "";

  const menuHtml = on.menu && d.menu.length ? `<section id="menu"><div class="wrap"><span class="eyebrow">Menu</span><h2>${esc(c.menu_title || "What we're serving")}</h2><p class="sub">${esc(c.menu_sub || "Prices before tax. Ask us about allergies — we're happy to help.")}</p>
${featured.length ? `<div class="featured">${featured.map((i) => `<div class="fi"><img src="${esc(i.image_url)}" alt="${esc(i.name)}" loading="lazy"><div><span style="color:inherit">${esc(i.name)}</span><span>${money(i.price)}</span></div></div>`).join("")}</div>` : ""}
<div class="menu">${d.menu.map((cat) => `<div class="cat"><h3>${esc(cat.name)}</h3>${(cat.items || []).map((i) => `<div class="it"><b>${esc(i.name)}</b><em>${money(i.price)}</em>${i.description ? `<p>${esc(i.description)}</p>` : ""}</div>`).join("")}</div>`).join("")}</div>
${d.links.order && on.order ? `<div style="margin-top:34px"><a class="btn p" href="${esc(d.links.order)}">Order for pickup</a></div>` : ""}</div></section>` : "";

  const eventsHtml = on.events && d.events.length ? `<section id="events" class="alt"><div class="wrap"><span class="eyebrow">Coming up</span><h2>Events</h2><div class="events">${d.events.map((e) => { const dt = e.starts_at ? new Date(e.starts_at) : null; const when = dt ? dt.toLocaleString("en-CA", { timeZone: v.timezone || "America/Toronto", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : ""; return `<div class="ev">${e.image_url ? `<img src="${esc(e.image_url)}" alt="" loading="lazy">` : ""}<div><small>${esc(when)}</small><b>${esc(e.title)}</b>${e.description ? `<p>${esc(String(e.description).slice(0, 140))}</p>` : ""}${e.ticket_url ? `<p style="margin-top:10px"><a class="btn g" style="padding:9px 14px;font-size:14px" href="${esc(e.ticket_url)}">Tickets</a></p>` : ""}</div></div>`; }).join("")}</div></div></section>` : "";

  const galleryHtml = on.gallery && d.gallery.length ? `<section id="gallery"><div class="wrap"><span class="eyebrow">Inside</span><h2>Photos</h2><div class="gallery" style="margin-top:28px">${d.gallery.slice(0, 7).map((g) => `<img src="${esc(g.url)}" alt="${esc(g.caption || name)}" loading="lazy">`).join("")}</div></div></section>` : "";

  const reviewsHtml = on.reviews && (d.reviews.length || (v.rating && v.review_count)) ? `<section id="reviews" class="alt"><div class="wrap"><span class="eyebrow">What people say</span><h2>Reviews</h2>
${v.rating && v.review_count ? `<div class="rating"><b>${Number(v.rating).toFixed(1)}</b><div><div class="st">${stars(v.rating)}</div><small>${Number(v.review_count).toLocaleString("en-CA")} reviews</small></div></div>` : ""}
${d.reviews.length ? `<div class="reviews">${d.reviews.map((r) => `<div class="rv"><div class="st">${stars(r.rating)}</div><p>“${esc(r.content)}”</p><small>${esc(r.name)}</small></div>`).join("")}</div>` : ""}</div></section>` : "";

  const rows = hoursRows(v.hours);
  const todayKey = (() => { try { return new Intl.DateTimeFormat("en-CA", { timeZone: v.timezone || "America/Toronto", weekday: "long" }).format(new Date()).toLowerCase(); } catch { return ""; } })();
  const visitHtml = on.hours ? `<section id="visit"><div class="wrap"><span class="eyebrow">Visit</span><h2>Hours & location</h2><div class="visit" style="margin-top:28px">
<div>${rows.length ? `<div class="hours">${rows.map((r) => `<div class="${r.key === todayKey ? "today" : ""}">${r.day}<span>${esc(r.text)}</span></div>`).join("")}</div>` : `<p class="sub">Call us for today's hours.</p>`}
<div class="info" style="margin-top:22px">${place ? `<p>${esc(place)}${v.postal_code ? " " + esc(v.postal_code) : ""}</p>` : ""}${v.phone ? `<p><a href="tel:${esc(tel)}">${esc(v.phone)}</a></p>` : ""}${v.instagram_url ? `<p><a href="${esc(v.instagram_url)}" rel="noopener" target="_blank">Instagram</a></p>` : ""}</div></div>
${on.map && place ? `<div class="map"><iframe title="Map" loading="lazy" referrerpolicy="no-referrer-when-downgrade" src="https://www.google.com/maps?q=${mapsQ}&output=embed"></iframe></div>` : ""}</div></div></section>` : "";

  return `<!DOCTYPE html>
<html lang="en" data-mode="${mode}">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(canonical)}">
${preview ? '<meta name="robots" content="noindex,nofollow">' : ""}
<meta property="og:type" content="website"><meta property="og:site_name" content="${esc(name)}"><meta property="og:locale" content="${country === "MX" ? "es_MX" : country === "US" ? "en_US" : "en_CA"}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(canonical)}">${hero ? `<meta property="og:image" content="${esc(hero)}"><meta name="twitter:image" content="${esc(hero)}">` : ""}<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(desc)}">
${v.lat && v.lng ? `<meta name="geo.position" content="${esc(v.lat)};${esc(v.lng)}"><meta name="ICBM" content="${esc(v.lat)}, ${esc(v.lng)}">` : ""}${v.city ? `<meta name="geo.placename" content="${esc(v.city)}">` : ""}
${hero ? `<link rel="preload" as="image" href="${esc(hero)}" fetchpriority="high">` : ""}
<script>(function(){try{var a=${autoMode ? "true" : "false"},s=localStorage.getItem("bc-mode"),m=s==="dark"||s==="light"?s:(a?(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):"${mode}");document.documentElement.setAttribute("data-mode",m)}catch(e){}})()</script>
<meta name="theme-color" content="${esc(accent)}">
${v.logo_url ? `<link rel="icon" href="${esc(v.logo_url)}">` : ""}
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,600;9..40,700;9..40,800${night ? "" : "&family=Fraunces:opsz,wght@9..144,500;9..144,600"}&display=swap" rel="stylesheet">
<script type="application/ld+json">${JSON.stringify(ld)}</script>
${faq.length ? `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) })}</script>` : ""}
<style>${css}</style>
</head>
<body class="${bar.length ? "hasbar" : ""}">
<nav class="nav"><div class="wrap"><a class="brand" href="#top">${v.logo_url ? `<img src="${esc(v.logo_url)}" alt="">` : ""}${esc(name)}</a><div class="links">${nav.map(([h, t]) => `<a href="${h}">${t}</a>`).join("")}</div><div class="right">${ctas[0] || ""}<button class="tg" type="button" aria-label="Switch light and dark mode" onclick="(function(){var h=document.documentElement,m=h.getAttribute('data-mode')==='dark'?'light':'dark';h.setAttribute('data-mode',m);try{localStorage.setItem('bc-mode',m)}catch(e){}})()"><svg class="sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg><svg class="moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg></button></div></div></nav>
<header class="hero" id="top">${night ? `<div class="bg" style="${hero ? `background-image:url('${esc(hero)}')` : "background:linear-gradient(135deg,#1a1a1a,#0c0c0c)"}"></div>` : ""}<div class="wrap"><div>
${[v.category, v.city].filter(Boolean).length ? `<span class="eyebrow">${esc([v.category, v.city].filter(Boolean).join(" · "))}</span><br>` : ""}
${o ? `<span class="open ${o.isOpen ? "" : "closed"}"><i></i>${o.isOpen ? `Open now · until ${esc(o.close)}` : `Closed now · opens ${esc(o.open)}`}</span>` : ""}
<h1>${esc(c.headline || name)}</h1>
${tagline ? `<p>${esc(tagline)}</p>` : about ? `<p>${esc(about.slice(0, 180))}</p>` : ""}
<div class="ctas">${ctas.slice(0, 2).join("")}</div>
${facts.length ? `<div class="facts">${facts.map((f) => f === place ? `<a href="https://www.google.com/maps/search/?api=1&query=${mapsQ}" target="_blank" rel="noopener">${ICON.pin}${esc(f)}</a>` : f === v.phone ? `<a href="tel:${esc(tel)}">${ICON.phone}${esc(f)}</a>` : `<span>${ICON.clock}${esc(f)}</span>`).join("")}</div>` : ""}</div>${night ? "" : `<div class="img" style="${hero ? `background-image:url('${esc(hero)}')` : ""}"></div>`}</div></header>
${offersHtml}
${specialsHtml}
${about && tagline ? `<section><div class="wrap"><span class="eyebrow">About</span><h2>${esc(c.about_title || `Welcome to ${name}`)}</h2><p class="sub" style="margin-bottom:0;font-size:18px;max-width:62ch">${esc(about)}</p></div></section>` : ""}
${menuHtml}
${eventsHtml}
${galleryHtml}
${reviewsHtml}
${faq.length ? `<section id="faq"${reviewsHtml ? "" : ' class="alt"'}><div class="wrap" style="max-width:820px"><span class="eyebrow">Good to know</span><h2>Questions people ask</h2><div class="faq">${faq.map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join("")}</div></div></section>` : ""}
${visitHtml}
<footer><div class="wrap"><div>© ${new Date().getFullYear()} ${esc(name)}${v.city ? " · " + esc(v.city) : ""}</div>${d.links.join && on.join ? `<a href="${esc(d.links.join)}" style="color:var(--accent);font-weight:700">Join our rewards →</a>` : ""}<a class="pw" href="https://barchata.com" rel="noopener"><img src="https://barchata.com/assets/barchata-icon.png" alt="">Powered by <b>BarChata</b></a>${v.city ? `<a href="https://www.barchata.com/sites/${esc(String(v.city).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""))}" rel="noopener">More places in ${esc(v.city)} →</a>` : ""}</div></footer>
${bar.length ? `<div class="bar">${bar.join("")}</div>` : ""}
${preview ? '<div class="preview">Preview — not published yet</div>' : ""}
${preview ? "" : `<script>(function(){try{if(/bot|crawl|spider|slurp|preview|lighthouse/i.test(navigator.userAgent))return;var b=JSON.stringify(${JSON.stringify(d.site.custom_domain ? { p_host: d.site.custom_domain } : { p_slug: s.slug })});fetch("${SUPABASE_URL}/rest/v1/rpc/site_hit",{method:"POST",keepalive:true,headers:{"Content-Type":"application/json","apikey":"${ANON}","Authorization":"Bearer ${ANON}"},body:b}).catch(function(){})}catch(e){}})()</script>`}
</body></html>`;
}

// Sites v3 (Dec 28, 2026): a landing page for one offer — barchata.com/site/<venue>/p/<page>. Same look as the site,
// one message, one button. Built in Biz → Website → Landing pages.
function renderPage(d, { canonical, preview, siteUrl }) {
  const v = d.venue, s = d.site, pg = d.page, th = s.theme || {}, c = s.content || {};
  const night = s.template !== "daylight";
  const accent = /^#[0-9a-f]{6}$/i.test(th.accent || "") ? th.accent : (v.brand_color && /^#[0-9a-f]{6}$/i.test(v.brand_color) ? v.brand_color : "#F27D26");
  const mode = th.mode === "light" || th.mode === "dark" ? th.mode : night ? "dark" : "light";
  const name = v.name || "Our place";
  const hero = pg.image_url || c.hero_image || v.cover_image || (d.gallery[0] && d.gallery[0].url) || "";
  const place = [v.address, v.city, v.province].filter(Boolean).filter((part, i, arr) => !arr.slice(0, i).some((prev) => String(prev).toLowerCase().includes(String(part).toLowerCase()))).join(", ");
  const mapsQ = encodeURIComponent([name, v.address, v.city, v.province].filter(Boolean).join(", "));
  const tel = (v.phone || "").replace(/[^\d+]/g, "");
  const o = openNow(v.hours, v.timezone);
  const kind = pg.cta_kind || "join";
  const ctaHref = kind === "join" ? d.links.join : kind === "order" ? d.links.order : kind === "call" ? (tel ? `tel:${tel}` : null) : kind === "directions" ? (place ? `https://www.google.com/maps/search/?api=1&query=${mapsQ}` : null) : kind === "book" || kind === "link" ? pg.cta_url : null;
  const ctaLabel = pg.cta_label || { join: "Claim it in the app", order: "Order now", call: "Call us", directions: "Get directions", book: "Book a table", link: "Learn more", none: "" }[kind];
  const title = `${pg.title} — ${name}`;
  const desc = pg.headline || pg.offer || `${pg.title} at ${name}${v.city ? ", " + v.city : ""}.`;
  const ends = pg.ends_at ? new Date(pg.ends_at) : null;
  const endsText = ends ? ends.toLocaleDateString("en-CA", { timeZone: v.timezone || "America/Toronto", weekday: "long", month: "long", day: "numeric" }) : "";
  const ld = { "@context": "https://schema.org", "@type": "Offer", name: pg.offer || pg.title, description: desc, url: canonical, validThrough: pg.ends_at || undefined, validFrom: pg.starts_at || undefined,
    offeredBy: { "@type": "LocalBusiness", name, url: siteUrl, telephone: v.phone || undefined, address: place || undefined } };
  const css = cssFor(night, accent) + `
.lp{min-height:calc(100vh - 64px);display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:center;gap:56px;padding:56px 22px;max-width:1080px;margin:0 auto}
.lp .img{aspect-ratio:4/5;border-radius:28px;background:var(--bg3) center/cover no-repeat;box-shadow:0 30px 80px var(--shadow)}
.lp h1{font-size:clamp(36px,5.2vw,62px);line-height:1.04;letter-spacing:-.025em;margin:12px 0 14px}
.lp .offer{display:inline-block;background:var(--accent);color:var(--onaccent);font-weight:800;font-size:clamp(18px,2.4vw,24px);padding:10px 18px;border-radius:14px;letter-spacing:-.01em}
.lp p.lead{font-size:clamp(17px,2vw,20px);color:var(--muted);max-width:50ch;margin:0 0 26px}
.lp .code{display:inline-flex;align-items:center;gap:10px;border:2px dashed var(--accent);border-radius:14px;padding:10px 16px;margin:0 0 22px;font-weight:700}.lp .code b{font-size:22px;letter-spacing:.12em;font-family:ui-monospace,Menlo,monospace}
.lp .cta{display:flex;gap:10px;flex-wrap:wrap;align-items:center}.lp .cta .btn.p{font-size:17px;padding:16px 26px}
.lp .meta{margin-top:26px;color:var(--muted);font-size:14.5px;display:flex;flex-wrap:wrap;gap:6px 18px}
.lp .gone{background:var(--bg3);border-radius:14px;padding:14px 16px;margin-bottom:18px;font-weight:600}
.lp .body{color:var(--text);font-size:16.5px;line-height:1.6;max-width:56ch;margin:0 0 22px;white-space:pre-line}
@media(max-width:820px){.lp{grid-template-columns:1fr;gap:24px;padding:28px 22px 40px}.lp .img{order:-1;aspect-ratio:16/10}}`;
  return `<!DOCTYPE html>
<html lang="en" data-mode="${mode}">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(canonical)}">
${preview || d.expired ? '<meta name="robots" content="noindex,nofollow">' : ""}
<meta property="og:type" content="website"><meta property="og:site_name" content="${esc(name)}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(canonical)}">${hero ? `<meta property="og:image" content="${esc(hero)}"><meta name="twitter:image" content="${esc(hero)}">` : ""}<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="${esc(accent)}">
${v.logo_url ? `<link rel="icon" href="${esc(v.logo_url)}">` : ""}
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,600;9..40,700;9..40,800${night ? "" : "&family=Fraunces:opsz,wght@9..144,500;9..144,600"}&display=swap" rel="stylesheet">
<script type="application/ld+json">${JSON.stringify(ld)}</script>
<script>(function(){try{var s=localStorage.getItem("bc-mode"),m=s==="dark"||s==="light"?s:"${mode}";document.documentElement.setAttribute("data-mode",m)}catch(e){}})()</script>
<style>${css}</style>
</head>
<body>
<nav class="nav"><div class="wrap"><a class="brand" href="${esc(siteUrl)}">${v.logo_url ? `<img src="${esc(v.logo_url)}" alt="">` : ""}${esc(name)}</a><div class="links"><a href="${esc(siteUrl)}#menu">Menu</a><a href="${esc(siteUrl)}#visit">Visit</a></div><div class="right">${ctaHref ? `<a class="btn p" href="${esc(ctaHref)}">${esc(ctaLabel)}</a>` : ""}<button class="tg" type="button" aria-label="Switch light and dark mode" onclick="(function(){var h=document.documentElement,m=h.getAttribute('data-mode')==='dark'?'light':'dark';h.setAttribute('data-mode',m);try{localStorage.setItem('bc-mode',m)}catch(e){}})()"><svg class="sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg><svg class="moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg></button></div></div></nav>
<main class="lp">
  <div>
    ${d.expired ? `<div class="gone">This offer ended${endsText ? ` on ${esc(endsText)}` : ""}. Here's what's on now:</div>` : d.not_yet ? `<div class="gone">Starts soon — check back${pg.starts_at ? ` on ${esc(new Date(pg.starts_at).toLocaleDateString("en-CA", { timeZone: v.timezone || "America/Toronto", weekday: "long", month: "long", day: "numeric" }))}` : ""}.</div>` : ""}
    ${pg.offer ? `<span class="offer">${esc(pg.offer)}</span>` : `<span class="eyebrow">${esc(name)}</span>`}
    <h1>${esc(pg.headline || pg.title)}</h1>
    ${pg.body ? `<p class="body">${esc(pg.body)}</p>` : ""}
    ${pg.code && !d.expired ? `<div class="code"><span>Show this code</span><b>${esc(pg.code)}</b></div>` : ""}
    <div class="cta">${ctaHref && !d.expired ? `<a class="btn p" href="${esc(ctaHref)}" onclick="try{navigator.sendBeacon&&fetch('${esc(d.clickUrl || "")}',{method:'POST',keepalive:true,headers:{'Content-Type':'application/json','apikey':'${esc(d.apikey || "")}'},body:'{\"p_id\":\"${esc(pg.id)}\"}'})}catch(e){}">${esc(ctaLabel)}</a>` : ""}<a class="btn g" href="${esc(siteUrl)}">See the full site</a></div>
    <div class="meta">${o ? `<span>${o.isOpen ? `Open now · until ${esc(o.close)}` : `Closed now · opens ${esc(o.open)}`}</span>` : ""}${place ? `<span>${esc(place)}</span>` : ""}${v.phone ? `<span>${esc(v.phone)}</span>` : ""}${ends && !d.expired ? `<span>Ends ${esc(endsText)}</span>` : ""}</div>
  </div>
  <div class="img" style="${hero ? `background-image:url('${esc(hero)}')` : ""}"></div>
</main>
<footer><div class="wrap"><div>© ${new Date().getFullYear()} ${esc(name)}${v.city ? " · " + esc(v.city) : ""}</div><a class="pw" href="https://barchata.com" rel="noopener"><img src="https://barchata.com/assets/barchata-icon.png" alt="">Powered by <b>BarChata</b></a></div></footer>
${preview ? '<div class="preview">Preview — not live yet</div>' : ""}
</body></html>`;
}

function notFound(res, msg) {
  res.statusCode = 404;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=30");
  res.end(`<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Not found — BarChata Sites</title><meta name="robots" content="noindex"><link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;700&display=swap" rel="stylesheet"><style>body{font-family:'DM Sans',sans-serif;background:#0C0C0C;color:#fff;display:grid;place-items:center;min-height:100vh;margin:0;text-align:center;padding:24px}h1{font-size:28px;margin:0 0 8px}p{color:rgba(255,255,255,.65);margin:0 0 20px}a{color:#F27D26;font-weight:700}</style></head><body><div><h1>${esc(msg || "This site isn't live yet")}</h1><p>If this is your business, publish it from BarChata Biz → Website.</p><a href="https://barchata.com">barchata.com</a></div></body></html>`);
}

module.exports = async (req, res) => {
  try {
    const url = new URL(req.url, "https://barchata.com");
    const slug = (url.searchParams.get("slug") || "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 40) || null;
    const page = (url.searchParams.get("page") || "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 40) || null;
    const preview = url.searchParams.get("preview") || null;
    // Dec 28, 2026: middleware.js passes ?host= for a venue's own domain; the headers are the fallback.
    const host = (url.searchParams.get("host") || String(req.headers["x-forwarded-host"] || req.headers.host || "")).toLowerCase().split(":")[0].replace(/[^a-z0-9.-]/g, "");
    const ownHost = /(^|\.)barchata\.com$/.test(host) && !/^(www\.)?barchata\.com$/.test(host) ? host : null;
    if (!slug && !ownHost && !host) return notFound(res);
    if (!ANON) { res.statusCode = 500; return res.end("Site renderer is not configured."); }

    const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/site_public`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: ANON, Authorization: `Bearer ${ANON}` },
      body: JSON.stringify({ p_slug: slug, p_host: slug ? null : host, p_preview: preview }),
    });
    if (!r.ok) { console.error("site_public", r.status, await r.text()); res.statusCode = 502; return res.end("Could not load this site right now."); }
    const data = await r.json();
    if (!data || !data.venue) return notFound(res);
    data.menu = data.menu || []; data.specials = data.specials || []; data.gallery = data.gallery || []; data.reviews = data.reviews || []; data.events = data.events || []; data.links = data.links || {};

    const canonical = data.site.custom_domain ? `https://${data.site.custom_domain}/` : `https://barchata.com/site/${data.site.slug}`;
    // Live landing pages show on the site as "Offers" (Dec 28, 2026).
    try {
      const orr = await fetch(`${SUPABASE_URL}/rest/v1/rpc/site_offers_public`, { method: "POST", headers: { "Content-Type": "application/json", apikey: ANON, Authorization: `Bearer ${ANON}` }, body: JSON.stringify({ p_slug: slug, p_host: slug ? null : host }) });
      data.offers = orr.ok ? (await orr.json()) || [] : [];
    } catch { data.offers = []; }
    data.offers = Array.isArray(data.offers) ? data.offers : [];
    if (page) {
      const pr = await fetch(`${SUPABASE_URL}/rest/v1/rpc/site_page_public`, { method: "POST", headers: { apikey: ANON, Authorization: `Bearer ${ANON}`, "Content-Type": "application/json" },
        body: JSON.stringify({ p_slug: slug, p_host: slug ? null : host, p_page: page, p_preview: preview }) });
      const pd = pr.ok ? await pr.json() : null;
      if (!pd || !pd.page) return notFound(res, "That offer isn't here");
      pd.clickUrl = `${SUPABASE_URL}/rest/v1/rpc/site_page_click`; pd.apikey = ANON;
      const pageCanonical = (data.site.custom_domain ? `https://${data.site.custom_domain}` : `https://barchata.com/site/${data.site.slug}`) + `/p/${pd.page.slug}`;
      res.statusCode = 200;
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Cache-Control", preview ? "no-store" : "public, s-maxage=60, stale-while-revalidate=600");
      res.end(renderPage(pd, { canonical: pageCanonical, preview: !!preview && !pd.page.is_live, siteUrl: canonical }));
      return;
    }
    const html = render(data, { canonical, preview: !!preview && data.site.status !== "published" });
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", preview ? "no-store" : "public, s-maxage=60, stale-while-revalidate=600");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.end(html);
  } catch (e) {
    console.error("site render failed", e);
    res.statusCode = 500; res.end("Something went wrong rendering this site.");
  }
};
module.exports.render = render;
module.exports.renderPage = renderPage;
