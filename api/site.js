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
// Owner-typed links: only web, phone, email or same-page links. Anything else (javascript:, data:) becomes "#".
const href = (u) => { const t = String(u ?? "").trim(); return esc(/^(https?:\/\/|tel:|mailto:|#|\/(?!\/))/i.test(t) ? t : /^[a-z0-9-]+(\.[a-z0-9-]+)+([\/?#]|$)/i.test(t) ? "https://" + t : "#"); };
// Photo addresses inside CSS url('…'): quotes, brackets and backslashes are percent-encoded so they can't break out.
const cssu = (u) => esc(String(u ?? "").replace(/['"()\\\s]/g, (c) => "%" + c.charCodeAt(0).toString(16).padStart(2, "0")));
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
// Offers and specials share one card. The picture is the offer's own, or the photo of the menu item it is about; with neither,
// the deal itself becomes the picture ("2 for 1", "$9.50") on the business's colour.
const DEAL_SKIP = new Set("house night nights special specials happy hour hours daily weekly with and the for all day off free every our your buy get half price deal offer draft glass monday tuesday wednesday thursday friday saturday sunday".split(" "));
const dealWords = (t) => (String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").match(/[a-z]{3,}/g) || []).map((w) => w.replace(/(?<=..[^s])s$/, "")).filter((w) => !DEAL_SKIP.has(w));
function dealPhoto(title, menu) {
  const want = dealWords(title); if (!want.length) return "";
  let best = null, top = 0;
  for (const c of menu || []) for (const i of c.items || []) {
    const has = dealWords(i.name), hit = want.filter((w) => has.includes(w)).length, score = hit / want.length + hit / (has.length || 1);
    if (hit && hit / want.length >= .5 && score > top) { top = score; best = i; }
  }
  return best && best.image_url || "";
}
function dealBig(...texts) {
  for (const t of texts) { const m = String(t || "").match(/\b\d+\s?(?:for|x|\/)\s?\d+\b|\b\d{1,3}\s?% off\b|\$\d+(?:\.\d\d)?(?: off)?|\bhalf[- ]price\b|\bbogo\b/i); if (m) return m[0]; }
  return "";
}
function dealCard({ photo, big, chips, title, price, text, url, label, name, soft, lead }) {
  return `<article class="dc${lead ? " lead" : ""}">${photo ? `<div class="dp" role="img" aria-label="${esc(title)}" style="background-image:url('${cssu(photo)}')"></div>` : `<div class="dp big" style="--l:${Math.max(4, String(big).length)}" aria-hidden="true"><b>${esc(big)}</b></div>`}<div class="dt">${chips.length ? `<div class="dk">${chips.map(([t, hot]) => `<span${hot ? ' class="hot"' : ""}>${esc(t)}</span>`).join("")}</div>` : ""}<h3>${esc(title)}${price ? ` <em>${esc(price)}</em>` : ""}</h3>${text ? `<p>${esc(text)}</p>` : ""}${url && !lead ? `<a class="da" href="${esc(url)}" aria-label="${esc(name || label)}">${esc(label)}</a>` : ""}</div>${url && lead ? `<a class="da${soft ? " soft" : ""}" href="${esc(url)}" aria-label="${esc(name || label)}">${esc(label)}</a>` : ""}</article>`;
}
const dealGrid = (n) => `<div class="dl${n > 4 ? " sm" : ""}">`;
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

// ---------------------------------------------------------------------------------------------------------------------
// Sites v4 design system (Dec 28, 2026). A site is a combination of tokens the owner picks in Biz → Website → Design:
//   layout   classic | editorial | bold | minimal | gallery      (how the top of the page and the sections are built)
//   font     modern | editorial | classic | grotesk | elegant | poster | warm   (a heading + body pairing)
//   palette  night | daylight | cream | forest | wine | slate | midnight | paper (both a dark and a light set; the visitor can flip)
//   accent   any hex · shape sharp | soft | round · mode dark | light | auto · order [...section keys] · content.blocks / announce
// PRESETS are the named starting points shown as "Templates"; everything in them can be changed afterwards.
// Old sites: template "night" → Night Out, "daylight" → Daylight, so nothing already published changes.
const FONTS = {
  modern:    { name: "Modern",    head: "'DM Sans',system-ui,sans-serif",            body: "'DM Sans',system-ui,sans-serif",        hw: 800, gf: "family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,600;9..40,700;9..40,800" },
  editorial: { name: "Editorial", head: "'Fraunces',Georgia,serif",                   body: "'DM Sans',system-ui,sans-serif",        hw: 600, ls: "-.01em", gf: "family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,600;9..40,700&family=Fraunces:opsz,wght@9..144,500;9..144,600" },
  classic:   { name: "Classic",   head: "'Playfair Display',Georgia,serif",           body: "'Inter',system-ui,sans-serif",          hw: 700, ls: "-.01em", gf: "family=Inter:wght@400;500;600;700&family=Playfair+Display:wght@600;700" },
  grotesk:   { name: "Grotesk",   head: "'Space Grotesk',system-ui,sans-serif",       body: "'Space Grotesk',system-ui,sans-serif",  hw: 700, ls: "-.03em", gf: "family=Space+Grotesk:wght@400;500;600;700" },
  elegant:   { name: "Elegant",   head: "'Cormorant Garamond',Georgia,serif",         body: "'Manrope',system-ui,sans-serif",        hw: 600, ls: "0", scale: 1.12, gf: "family=Cormorant+Garamond:wght@600;700&family=Manrope:wght@400;500;600;700;800" },
  poster:    { name: "Poster",    head: "'Oswald',Impact,sans-serif",                 body: "'Work Sans',system-ui,sans-serif",      hw: 600, ls: ".01em", upper: true, gf: "family=Oswald:wght@500;600;700&family=Work+Sans:wght@400;500;600;700" },
  warm:      { name: "Warm",      head: "'Lora',Georgia,serif",                       body: "'Source Sans 3',system-ui,sans-serif",  hw: 600, ls: "-.01em", gf: "family=Lora:wght@600;700&family=Source+Sans+3:wght@400;600;700" },
};
const PALETTES = {
  night:    { name: "Night",    mode: "dark",  dark: ["#0C0C0C", "#141414", "#1B1B1B", "#F5F3EE"], light: ["#FBFAF7", "#FFFFFF", "#F2EFE9", "#121212"] },
  daylight: { name: "Daylight", mode: "light", dark: ["#0C0C0C", "#141414", "#1B1B1B", "#F5F3EE"], light: ["#FBFAF7", "#FFFFFF", "#F2EFE9", "#121212"] },
  cream:    { name: "Cream",    mode: "light", dark: ["#1C1612", "#241D18", "#2E251E", "#F3EBDD"], light: ["#F4EEE2", "#FFFCF5", "#EADFCB", "#241B12"] },
  forest:   { name: "Forest",   mode: "dark",  dark: ["#0E1813", "#152219", "#1C2D22", "#EDF3EE"], light: ["#F0F4EF", "#FFFFFF", "#E1E9E2", "#10201A"] },
  wine:     { name: "Wine",     mode: "dark",  dark: ["#180B10", "#221017", "#2D1620", "#F7ECEF"], light: ["#F8F1F3", "#FFFFFF", "#EFE1E6", "#2A0F1A"] },
  slate:    { name: "Slate",    mode: "light", dark: ["#0F141B", "#161C25", "#1E2631", "#EDF1F7"], light: ["#EEF1F4", "#FFFFFF", "#E1E6EB", "#0F172A"] },
  midnight: { name: "Midnight", mode: "dark",  dark: ["#0A0F1F", "#10172E", "#16203A", "#EDF0FF"], light: ["#EEF1FA", "#FFFFFF", "#E0E5F3", "#0D1230"] },
  paper:    { name: "Paper",    mode: "light", dark: ["#111111", "#181818", "#202020", "#F4F4F4"], light: ["#FFFFFF", "#FAFAFA", "#F1F1F1", "#111111"] },
};
const SHAPES = { sharp: { r: "6px", rb: "8px", rs: "4px" }, soft: { r: "18px", rb: "12px", rs: "10px" }, round: { r: "28px", rb: "999px", rs: "14px" } };
const LAYOUTS = ["classic", "editorial", "bold", "minimal", "gallery"];
const PRESETS = {
  night:    { name: "Night Out", layout: "classic",   font: "modern",    palette: "night",    shape: "soft",  accent: "#F27D26" },
  daylight: { name: "Daylight",  layout: "editorial", font: "editorial", palette: "daylight", shape: "round", accent: "#F27D26" },
  bistro:   { name: "Bistro",    layout: "editorial", font: "classic",   palette: "cream",    shape: "soft",  accent: "#B4472B" },
  taproom:  { name: "Taproom",   layout: "bold",      font: "poster",    palette: "forest",   shape: "sharp", accent: "#E0A526" },
  lounge:   { name: "Lounge",    layout: "classic",   font: "elegant",   palette: "wine",     shape: "round", accent: "#D4A373" },
  cafe:     { name: "Café",      layout: "minimal",   font: "warm",      palette: "paper",    shape: "soft",  accent: "#2F6B4F" },
  studio:   { name: "Studio",    layout: "gallery",   font: "grotesk",   palette: "slate",    shape: "sharp", accent: "#1D4ED8" },
  midnight: { name: "Midnight",  layout: "bold",      font: "modern",    palette: "midnight", shape: "round", accent: "#F27D26" },
};
// How the menu shows item photos (added in Biz → Menu): auto = small photo beside items that have one · cards = big photo
// cards first, then the rest as a list · list = words only. Photos open larger when tapped.
const MENU_STYLES = ["auto", "cards", "list"];
const { bookSection, bookCss } = require("./_book.js");
const BOOK_API = "https://biz.barchata.com/api/bookings/site";
const DEFAULT_ORDER = ["offers", "bartv", "book", "specials", "about", "blocks", "menu", "events", "gallery", "feed", "reviews", "join", "faq", "visit"];
// A section added after an owner saved their order goes where it normally sits, not at the bottom of the page.
function fillOrder(saved) {
  const out = [...new Set(saved)];
  DEFAULT_ORDER.forEach((k, i) => { if (out.includes(k)) return; const next = DEFAULT_ORDER.slice(i + 1).find((x) => out.includes(x)); out.splice(next ? out.indexOf(next) : out.length, 0, k); });
  return out;
}
const hex = (h, fb) => (/^#[0-9a-f]{6}$/i.test(h || "") ? h : fb);
// Pick white or near-black text for a button on the accent (WCAG-ish luminance).
const lum = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255].map((c) => { c /= 255; return c <= .03928 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4); }).reduce((a, c, i) => a + c * [.2126, .7152, .0722][i], 0); };
// the accent as text: moved toward black or white only when it would be hard to read on that background (3:1, it is bold)
function inkOn(accent, bg) {
  const L = lum(bg), dark = L > .4; let h = accent;
  for (let k = 0; k < 12; k++) {
    const a = lum(h), ratio = (Math.max(a, L) + .05) / (Math.min(a, L) + .05); if (ratio >= 3) break;
    const n = parseInt(h.slice(1), 16); h = "#" + [n >> 16 & 255, n >> 8 & 255, n & 255].map((c) => Math.round(dark ? c * .88 : c + (255 - c) * .14).toString(16).padStart(2, "0")).join("");
  }
  return h;
}
function onColor(h) {
  const n = parseInt(h.slice(1), 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const L = [r, g, b].map((c) => { c /= 255; return c <= .03928 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4); });
  return (.2126 * L[0] + .7152 * L[1] + .0722 * L[2]) > .5 ? "#111111" : "#FFFFFF";
}
// ---- Social links (Dec 28, 2026): saved in the site's content as @name or a link. Same rules as barchata-biz src/lib/socialLinks.ts.
const SOCIALS = [
  { key: "instagram", name: "Instagram", hosts: ["instagram.com"], base: "https://www.instagram.com/", hint: "@yourname", d: "M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 1 0 0 12.324 6.162 6.162 0 0 0 0-12.324zM12 16a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm6.406-11.845a1.44 1.44 0 1 0 0 2.881 1.44 1.44 0 0 0 0-2.881z" },
  { key: "facebook", name: "Facebook", hosts: ["facebook.com", "fb.com", "m.facebook.com"], base: "https://www.facebook.com/", hint: "yourpage, or paste the link", d: "M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" },
  { key: "tiktok", name: "TikTok", hosts: ["tiktok.com"], base: "https://www.tiktok.com/@", hint: "@yourname", d: "M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1V9.01a6.27 6.27 0 0 0-.79-.05 6.34 6.34 0 0 0-6.34 6.34 6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.33-6.34V8.69a8.18 8.18 0 0 0 4.78 1.52V6.76a4.85 4.85 0 0 1-1.01-.07z" },
  { key: "x", name: "X", hosts: ["x.com", "twitter.com"], base: "https://x.com/", hint: "@yourname", d: "M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" },
];
function socialUrl(key, raw) {
  const n = SOCIALS.find((s) => s.key === key), t = String(raw || "").trim();
  if (!n || !t) return "";
  if (/^@?[\w.-]{2,60}$/.test(t) && !/\.(com|ca|net|org|mx|co|io)$/i.test(t)) return n.base + t.replace(/^@/, "");
  try {
    const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`), h = u.hostname.toLowerCase().replace(/^www\./, "");
    if (!n.hosts.includes(h) || !/^\/[\w.@%/-]{2,}$/.test(u.pathname)) return "";
    const id = u.pathname === "/profile.php" ? u.searchParams.get("id") : null;
    return `https://${h === "twitter.com" ? "x.com" : `${key === "x" ? "" : "www."}${n.hosts[0]}`}${u.pathname.replace(/\/$/, "")}${id && /^\d+$/.test(id) ? `?id=${id}` : ""}`;
  } catch { return ""; }
}
function socialList(c, v) {
  return SOCIALS.map((n) => ({ ...n, url: socialUrl(n.key, c[`social_${n.key}`] === undefined && n.key === "instagram" ? v.instagram_url : c[`social_${n.key}`]) })).filter((n) => n.url);
}
// How the logos look (Dec 28, 2026): plain (default), brand (each network's own colours), accent (the business's colour) or any #colour.
const socialLook = (v) => v === "brand" ? ' brand"' : v === "accent" ? ' one" style="--sc:var(--accent);--so:var(--onaccent)"' : /^#[0-9a-f]{6}$/i.test(v || "") ? ` one" style="--sc:${v};--so:${onColor(v)}"` : '"';
const socialIcons = (list, name, look) => list.length ? `<div class="soc${socialLook(look)}>${list.map((n) => `<a data-n="${n.key}" href="${esc(n.url)}" target="_blank" rel="noopener me" aria-label="${esc(name)} on ${n.name}" title="${n.name}"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${n.d}"/></svg></a>`).join("")}</div>` : "";
// ---- The business's own brand, top left (Dec 28, 2026). A wide logo already carries the name, so the name steps aside;
// no logo, or one that won't load, shows the first letter on the business's colour. Never an empty corner.
const letter = (name) => (String(name || "").match(/[\p{L}\p{N}]/u) || ["•"])[0].toUpperCase();
function brandLink(v, name, href) {
  return `<a class="brand" href="${href}" aria-label="${esc(name)}">${v.logo_url ? `<img src="${esc(v.logo_url)}" alt="" onload="if(this.naturalWidth>this.naturalHeight*1.8)this.parentNode.classList.add('wide')" onerror="this.nextElementSibling.hidden=false;this.remove()">` : ""}<i class="mono"${v.logo_url ? " hidden" : ""} aria-hidden="true">${esc(letter(name))}</i><span>${esc(name)}</span></a>`;
}
function favicon(v, name, accent) {
  if (v.logo_url) return `<link rel="icon" href="${esc(v.logo_url)}">`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="15" fill="${accent}"/><text x="32" y="45" font-family="Arial,sans-serif" font-size="38" font-weight="700" text-anchor="middle" fill="${onColor(accent)}">${esc(letter(name))}</text></svg>`;
  return `<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,${encodeURIComponent(svg)}">`;
}
// ---- Live feed (Dec 28, 2026): reviews, photos and stories guests share in BarChata Social. Off until the business turns it on.
const F_ICON = {
  play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5Z"/></svg>',
  ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z"/><path d="m9 12 2 2 4-4"/></svg>',
};
// A booking review can be changed later, so its stars and words are part of the key: an open page then swaps the card.
const feedKey = (i) => `${i.kind}-${i.id}-${i.pinned ? 1 : 0}${String(i.reply || "").length}${i.visit ? `-${i.rating}-${i.created_at}` : ""}`;
const feedStars = (n) => "★★★★★".slice(0, n) + "☆☆☆☆☆".slice(0, 5 - n);
const isMedia = (u) => /^https:\/\//i.test(u || "");
function feedCard(i, venueName) {
  const vid = i.media_type === "video", who = i.ours ? venueName : i.kind === "review" ? i.person : i.username ? `@${i.username}` : i.person;
  const pic = vid ? i.poster : i.media_url;
  const badge = i.kind === "story" ? `<span class="fb st" data-x="${esc(i.expires_at)}">Story</span>` : i.ours ? `<span class="fb">From us</span>` : i.pinned ? `<span class="fb">Pinned</span>` : "";
  const media = i.kind !== "review" && isMedia(i.media_url) ? `<button type="button" class="fm" data-fl="${esc(i.media_url)}"${vid ? " data-v" : ""} data-b="${esc(i.body || "")}" data-w="${esc(who)}" aria-label="${vid ? "Play the video" : "See the photo"} from ${esc(who)}">${isMedia(pic) ? `<img src="${esc(pic)}" alt="${esc(i.body ? String(i.body).slice(0, 120) : `Photo from ${who}`)}" loading="lazy"${vid ? "" : ` onerror="this.closest('.fc').remove()"`}>` : `<span class="nop"></span>`}${vid ? `<span class="pl">${F_ICON.play}</span>` : ""}${badge}</button>` : "";
  const av = isMedia(i.avatar_url) && !i.ours ? `<img src="${esc(i.avatar_url)}" alt="" loading="lazy" onerror="this.remove()">` : `<span class="av">${esc(String(who).replace("@", "").slice(0, 1).toUpperCase())}</span>`;
  const name = i.username && !i.ours && i.kind !== "review" ? `<a href="https://barchata.com/u/${esc(encodeURIComponent(i.username))}" rel="ugc nofollow noopener" target="_blank"><b>${esc(who)}</b></a>` : `<b>${esc(who)}</b>`;
  return `<article class="fc${i.verified ? " vf" : ""}" data-k="${esc(feedKey(i))}" data-t="${i.kind === "post" ? "photo" : esc(i.kind)}">${media}<div class="ft">${i.kind === "review" ? `<div class="s" role="img" aria-label="${Number(i.rating)} out of 5">${feedStars(Number(i.rating) || 0)}</div>` : ""}${i.body ? `<p>${esc(i.body)}</p>` : ""}${i.verified ? `<div class="fv" title="${i.visit ? `They booked with ${esc(venueName)} and came in` : "BarChata checked this guest's receipt"}">${F_ICON.ok} ${i.visit ? "Verified visit" : "Verified review"}</div>` : i.visit ? `<div class="fv bk">Booked here</div>` : ""}<div class="fw">${av}${name}<time datetime="${esc(i.created_at)}"></time></div>${i.reply ? `<div class="fr"><b>Reply from ${esc(venueName)}</b>${esc(i.reply)}</div>` : ""}</div></article>`;
}
function feedSection(f, v, s) {
  const items = f.items || [], kinds = [["review", "Reviews"], ["photo", "Photos"], ["story", "Stories"]].filter(([k]) => items.some((i) => (i.kind === "post" ? "photo" : i.kind) === k));
  const share = `https://barchata.com/venue/${esc(v.id)}?site=${encodeURIComponent(s.slug)}`, q = s.custom_domain ? `host=${encodeURIComponent(s.custom_domain)}` : `slug=${encodeURIComponent(s.slug)}`;
  const avg = f.reviews && f.average && f.count ? `<div class="rating"><b>${Number(f.average).toFixed(1)}</b><div><div class="st" aria-hidden="true">${stars(f.average)}</div><small>${Number(f.count).toLocaleString("en-CA")} BarChata review${Number(f.count) === 1 ? "" : "s"}${f.chosen ? ", not all shown here" : ""}</small></div></div>` : "";
  return `<section id="feed"${items.length ? "" : " data-empty"}><div class="wrap"><span class="eyebrow">Live from BarChata</span><h2>${esc(f.title || "What people are saying")}</h2><div class="fdh">${avg}<span class="fdlive"><i></i>New posts appear here by themselves</span></div>
<div class="fdc"${kinds.length > 1 ? "" : " hidden"}><button type="button" data-f="" aria-pressed="true">All</button>${[["review", "Reviews"], ["photo", "Photos"], ["story", "Stories"]].map(([k, n]) => `<button type="button" data-f="${k}" aria-pressed="false"${kinds.some(([x]) => x === k) ? "" : " hidden"}>${n}</button>`).join("")}<button type="button" class="vf" data-f="vf" aria-pressed="false"${items.some((i) => i.verified) ? "" : " hidden"}>${F_ICON.ok}Verified</button></div>
<div class="fd${f.layout === "strip" ? " strip" : ""}"${f.layout === "strip" ? ' tabindex="0" role="region" aria-label="Posts and reviews"' : ""} data-n="${esc(v.name)}">${items.map((i) => feedCard(i, v.name)).join("")}</div>
<p class="fde" style="color:var(--muted)"${items.length ? " hidden" : ""}>Nothing here yet. Be the first to share.</p>
<div class="fdf"><button type="button" class="fdm" hidden>Show more</button><a class="btn p" href="${share}" target="_blank" rel="noopener" onclick="this.href='${share}&amp;look='+(document.documentElement.getAttribute('data-mode')==='dark'?'dark':'light')">Share yours in the app</a><p>${f.chosen ? `${esc(v.name)} chose the reviews shown here. The average counts all of them. ` : ""}Posts come from people who tagged ${esc(v.name)} in the BarChata app. Is one yours? Delete it or make your account private in the app and it comes off this page. ${items.some((i) => i.verified) ? "Verified means BarChata checked the guest's receipt, or that they booked and came in. " : ""}${items.some((i) => i.visit) ? "Left a review after a booking? You can change it from your booking link. " : ""}<a href="mailto:support@barchata.com?subject=${encodeURIComponent(`Report a post on ${v.name}'s website`)}">Report a post</a></p></div></div>
<dialog class="lb fl" id="fl" aria-label="Post"><button type="button" aria-label="Close">×</button><span></span><div><b></b><p></p></div></dialog>
<script>(function(){var S=document.getElementById("feed"),L=S.querySelector(".fd"),M=S.querySelector(".fdm"),E=S.querySelector(".fde"),C=S.querySelector(".fdc"),D=document.getElementById("fl"),strip=L.classList.contains("strip"),f="",max=innerWidth<=600?6:12,all=false;
function ago(t){var m=Math.round((Date.now()-new Date(t))/6e4);if(m<1)return"just now";if(m<60)return m+" min ago";var h=Math.round(m/60);if(h<24)return h+" h ago";var d=Math.round(h/24);return d<30?d+(d>1?" days ago":" day ago"):new Date(t).toLocaleDateString("en-CA",{month:"short",year:"numeric"})}
function draw(){var n=0,k={},c=[].slice.call(L.children);c.forEach(function(e){var vf=e.classList.contains("vf");k[e.dataset.t]=1;if(vf)k.vf=1;var m=!f||(f==="vf"?vf:e.dataset.t===f);if(m)n++;e.hidden=!m||(!strip&&!all&&n>max);e.querySelector("time").textContent=ago(e.querySelector("time").dateTime);var b=e.querySelector("[data-x]");if(b){var h=Math.ceil((new Date(b.dataset.x)-Date.now())/36e5);if(h<=0)e.hidden=true;else b.textContent="Story · "+h+" h left"}});M.hidden=strip||all||n<=max;E.hidden=!!c.length;S.toggleAttribute("data-empty",!E.hidden);C.hidden=Object.keys(k).length<2;[].forEach.call(C.children,function(b){b.hidden=!!b.dataset.f&&!k[b.dataset.f];b.setAttribute("aria-pressed",b.dataset.f===f)});if(f&&!k[f]){f="";draw()}}
C.addEventListener("click",function(e){var b=e.target.closest("button");if(b){f=b.dataset.f;all=false;draw()}});M.addEventListener("click",function(){all=true;draw()});
L.addEventListener("click",function(e){var b=e.target.closest("[data-fl]");if(!b||!D.showModal)return;var h=D.querySelector("span"),m;h.textContent="";if("v"in b.dataset){m=document.createElement("video");m.controls=true;m.autoplay=true;m.playsInline=true}else{m=document.createElement("img");m.alt=b.dataset.b||"Photo"}m.src=b.dataset.fl;h.appendChild(m);D.querySelector("b").textContent=b.dataset.w;D.querySelector("p").textContent=b.dataset.b;D.showModal()});
D.addEventListener("click",function(e){if(e.target===D||e.target.closest("button"))D.close()});D.addEventListener("close",function(){D.querySelector("span").textContent=""});
function get(){if(document.hidden)return;fetch("/api/site?feed=1&${q}").then(function(r){return r.ok?r.json():null}).then(function(j){if(!j||!j.items)return;if(j.off){S.hidden=true;return}S.hidden=false;var old={};[].forEach.call(L.children,function(e){old[e.dataset.k]=e});var ks=Object.keys(old),same=ks.length===j.items.length&&j.items.every(function(i){return old[i.k]});if(!same){var fr=document.createDocumentFragment();j.items.forEach(function(i){var e=old[i.k];if(!e){var t=document.createElement("template");t.innerHTML=i.h;e=t.content.firstElementChild;e.classList.add("new")}fr.appendChild(e)});L.textContent="";L.appendChild(fr)}draw()}).catch(function(){})}
draw();${s.designing ? "" : 'setTimeout(get,4000);setInterval(get,25000);document.addEventListener("visibilitychange",get)'}})()</script></section>`;
}

// ---- BarTV on the website (Dec 28, 2026): what the business's screens are playing, and its live shows. Visitors press play, because
// live camera shows cost streaming time for each viewer. The picture is the same public page the BarChata app shows.
const TV_WHAT = { golive: "Live now", game: "Trivia is on now", callit: "Call It is on now", giveaway: "Giveaway on now", draw: "Draw on now", screens: "On air now" };
const TV_KIND = { game: "Trivia", callit: "Call It", giveaway: "Giveaway", draw: "Draw" };
function tvState(t, tz) {
  const live = t && t.live && TV_WHAT[t.live.what] ? t.live : null;
  const when = (d) => new Date(d).toLocaleString("en-CA", { timeZone: tz || "America/Toronto", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  return { on: !!live, big: !!live && live.what !== "screens", tag: live ? TV_WHAT[live.what] : "", title: live ? live.title || (live.what === "screens" ? "See what's on our screens" : "Watch from here") : "", viewers: live ? Number(live.viewers) || 0 : 0,
    up: ((t && t.upcoming) || []).map((u) => `<div><small>${esc(when(u.starts_at))}</small><b>${esc(u.title || TV_KIND[u.kind] || "On BarTV")}</b>${u.title ? `<span style="color:var(--muted);font-size:13.5px">${esc(TV_KIND[u.kind] || "")}</span>` : ""}</div>`).join("") };
}
const OFF_AIR = "Nothing playing right now";
function tvSection(t, v, s, poster, designing) {
  const st = tvState(t, v.timezone), id = /^[0-9a-f-]{36}$/i.test(v.id || "") ? v.id : "", q = s.custom_domain ? `host=${encodeURIComponent(s.custom_domain)}` : `slug=${encodeURIComponent(s.slug)}`;
  const h = (o) => o.on ? "Watch us live" : o.up ? "Coming up on BarTV" : "Watch us on BarTV";
  return `<section id="bartv"><div class="wrap"><span class="eyebrow">BarTV</span><h2>${h(st)}</h2>
<div class="tvw"><div class="tvf${st.on ? "" : " off"}"><button type="button" class="tvp"${st.on ? "" : " disabled"}${poster ? ` style="background-image:url('${cssu(poster)}')"` : ""} aria-label="Watch ${esc(v.name)} on BarTV"><span><span class="tvn${st.big ? "" : " on"}"><i></i><em style="font-style:normal">${esc(st.on ? st.tag : "Off air")}</em></span><span class="pb">${F_ICON.play}</span><b>${esc(st.on ? st.title : OFF_AIR)}</b><small>Our live shows, games and screens play right here. Check back when we're open.</small></span></button></div>
<div class="tvb"><button type="button" class="fdm" data-a="full" hidden>Full screen</button><button type="button" class="fdm" data-a="stop" hidden>Stop</button><a class="fdm" style="display:inline-flex;align-items:center" href="https://barchata.com/venue/${esc(id)}?site=${encodeURIComponent(s.slug || "")}&amp;see=bartv" target="_blank" rel="noopener" onclick="this.href=this.href.replace(/&look=\\w+/,'')+'&look='+(document.documentElement.getAttribute('data-mode')==='dark'?'dark':'light')">Open BarTV in the app</a><span class="tvv">${st.viewers > 4 ? `${st.viewers} watching` : ""}</span></div></div>
<div class="tvu">${st.up}</div></div>
<script>(function(){var S=document.getElementById("bartv"),T=document.getElementById("tvt"),F=S.querySelector(".tvf"),P=S.querySelector(".tvp"),A=S.querySelector("[data-a=full]"),B=S.querySelector("[data-a=stop]"),X=null;
function stop(){if(X){X.remove();X=null}P.hidden=false;P.style.display="";A.hidden=B.hidden=true}
P.addEventListener("click",function(){if(X)return;X=document.createElement("iframe");X.title="BarTV";X.allow="autoplay; fullscreen";X.src="https://biz.barchata.com/tv?watch=${esc(id)}";F.appendChild(X);P.style.display="none";A.hidden=B.hidden=false});
B.addEventListener("click",stop);A.addEventListener("click",function(){if(F.requestFullscreen)F.requestFullscreen().catch(function(){});else window.open("https://barchata.com/bartv/${esc(id)}","_blank","noopener")});
function get(){if(document.hidden)return;fetch("/api/site?tv=1&${q}").then(function(r){return r.ok?r.json():null}).then(function(j){if(!j||!("on"in j))return;if(T){T.hidden=!j.big;T.querySelector("b").textContent=j.tag+(j.title?": "+j.title:"")}if(!j.on&&X)stop();F.classList.toggle("off",!j.on);P.disabled=!j.on;S.querySelector("h2").textContent=j.on?"Watch us live":j.up?"Coming up on BarTV":"Watch us on BarTV";var n=S.querySelector(".tvn");n.className="tvn"+(j.big?"":" on");n.querySelector("em").textContent=j.on?j.tag:"Off air";P.querySelector("b").textContent=j.on?j.title:"${OFF_AIR}";S.querySelector(".tvv").textContent=j.viewers>4?j.viewers+" watching":"";S.querySelector(".tvu").innerHTML=j.up}).catch(function(){})}
${designing ? "" : 'setTimeout(get,3000);setInterval(get,30000);document.addEventListener("visibilitychange",get)'}})()</script></section>`;
}

// ---- Join the rewards program on the website (Dec 28, 2026). The form goes straight to site_join, which files the person as a member of
// this business with their consent. No password. An account in the app is a next step, not a hurdle.
function joinSection(j, v, s, preview) {
  const o = j && j.offer, rw = (j && j.rewards) || [], name = v.name || "Our";
  const who = JSON.stringify(s.custom_domain ? { p_slug: null, p_host: s.custom_domain } : { p_slug: s.slug, p_host: null }).replace(/</g, "\\u003c");
  return `<section id="join"><div class="wrap jn"><div><span class="eyebrow">Rewards</span><h2>Join our rewards</h2><p class="sub" style="margin-bottom:0">Collect Hearts when you visit and use them for something good. It's free.</p>
${o ? `<div class="jo"><b>${esc(o.offer)}</b><small>Yours when you join. Good for ${Number(o.valid_days)} days.${o.bonus_hearts ? ` Join with your email, then make a free BarChata account, and get ${num0(o.bonus_hearts)} Hearts too.` : ""}${o.fine_print ? ` ${esc(o.fine_print)}` : ""}</small></div>` : ""}
${rw.length ? `<ul class="jr">${rw.map((x) => `<li><span>${esc(x.title)}</span><em>${num0(x.hearts)} Hearts</em></li>`).join("")}</ul>` : ""}${!o && !rw.length ? `<ol class="hw"><li><div><b>Join free</b><span>Your name and an email or mobile number.</span></div></li><li><div><b>Collect Hearts</b><span>Tell our staff you're a member when you visit.</span></div></li><li><div><b>Use them</b><span>Trade your Hearts for something good.</span></div></li></ol>` : ""}</div>
<div><form class="jf" id="jf" novalidate><label>Your name<input name="n" autocomplete="name" maxlength="60" required></label><label>Email or mobile number<input name="c" autocomplete="email" maxlength="120" required></label><label class="hp" aria-hidden="true">Leave this empty<input name="w" tabindex="-1" autocomplete="off"></label>
<label class="ck"><input type="checkbox" name="a" required><span>I'm 18 or older and of legal drinking age where I live. ${esc(name)} can have my name and contact for its rewards program, and I agree to the BarChata <a href="https://barchata.com/terms" target="_blank" rel="noopener">Terms</a> and <a href="https://barchata.com/privacy" target="_blank" rel="noopener">Privacy Policy</a>.</span></label>
<label class="ck"><input type="checkbox" name="m"><span>Send me offers by email or text. Optional, and I can stop any time.</span></label>
<p class="je" role="alert"></p><button class="btn p" type="submit">Join rewards</button></form><div class="jf jd" id="jd" hidden tabindex="-1"></div></div></div>
<script>(function(){var f=document.getElementById("jf"),d=document.getElementById("jd"),e=f.querySelector(".je"),b=f.querySelector("button"),K="bc-join-${esc(v.id)}",W=${who},t0=Date.now();
function add(t,x,c){var n=document.createElement(t);n.textContent=x;if(c)n.className=c;d.appendChild(n);return n}
function done(j,back){d.textContent="";add("h3",j.again?"You're all set":back?"You're a member":"Welcome!");if(j.code&&(!j.expires_at||new Date(j.expires_at)>new Date())){add("p","Show this code to our staff for: "+j.offer);add("div",j.code,"cd");add("p","Good until "+new Date(j.expires_at).toLocaleDateString("en-CA",{month:"long",day:"numeric",year:"numeric"})+". Take a screenshot so you have it.")}else add("p",j.again?"You had already joined with that contact. Nothing else to do.":"You're on our member list. Tell our staff your name next time you visit.");if(j.bonus_hearts)add("p",j.bonus_hearts+" Hearts are waiting. Make a free BarChata account with the same email to get them.");var a=add("a","Get the BarChata app to collect Hearts","btn p");a.href="https://barchata.com/get";a.target="_blank";a.rel="noopener";f.hidden=true;d.hidden=false}
try{var o=JSON.parse(localStorage.getItem(K)||"null");if(o)done(o,true)}catch(x){}
f.addEventListener("submit",function(ev){ev.preventDefault();e.textContent="";var n=f.n.value.trim(),c=f.c.value.trim();if(n.length<2){e.textContent="Type your name.";f.n.focus();return}if(!c){e.textContent="Add your email or mobile number.";f.c.focus();return}if(!f.a.checked){e.textContent="Tick the first box to join.";f.a.focus();return}
${preview ? 'e.textContent="This is a preview. The form works on your live site.";return;' : ""}
if(f.w.value||Date.now()-t0<1500){e.textContent="Try again in a moment.";return}b.disabled=true;b.textContent="Joining…";
fetch("${SUPABASE_URL}/rest/v1/rpc/site_join",{method:"POST",headers:{"Content-Type":"application/json",apikey:"${ANON}",Authorization:"Bearer ${ANON}"},body:JSON.stringify(Object.assign({p_name:n,p_contact:c,p_marketing:f.m.checked,p_agree:true},W))}).then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.code==="P0001"?j.message:"");return j})}).then(function(j){try{localStorage.setItem(K,JSON.stringify({code:j.code,offer:j.offer,expires_at:j.expires_at,bonus_hearts:j.bonus_hearts}))}catch(x){}done(j);d.focus()}).catch(function(x){e.textContent=x.message&&!/fetch|network|load/i.test(x.message)?x.message:"That didn't go through. Check your internet and try again."}).then(function(){b.disabled=false;b.textContent="Join rewards"})})})()</script></section>`;
}
const num0 = (n) => Number(n).toLocaleString("en-CA");

// Resolve everything the renderer needs from the saved site (+ an optional override while the owner is designing).
function tokens(s, v) {
  const th = Object.assign({}, s.theme || {});
  const preset = PRESETS[th.preset] || (s.template === "daylight" ? PRESETS.daylight : PRESETS.night);
  const layout = LAYOUTS.includes(th.layout) ? th.layout : preset.layout;
  const font = FONTS[th.font] ? th.font : preset.font;
  const palette = PALETTES[th.palette] ? th.palette : preset.palette;
  const shape = SHAPES[th.shape] ? th.shape : preset.shape;
  const accent = hex(th.accent, hex(v && v.brand_color, preset.accent));
  const pal = PALETTES[palette];
  const mode = th.mode === "light" || th.mode === "dark" ? th.mode : pal.mode;
  const autoMode = th.mode === "auto";
  const order = Array.isArray(th.order) && th.order.length ? fillOrder(th.order.filter((k) => DEFAULT_ORDER.includes(k))) : DEFAULT_ORDER;
  const menuStyle = MENU_STYLES.includes(th.menu) ? th.menu : "auto";
  return { menuStyle, layout, font, palette, shape, accent, mode, autoMode, order, F: FONTS[font], P: pal, S: SHAPES[shape], preset };
}
function fontLink(t) { return `<link href="https://fonts.googleapis.com/css2?${t.F.gf}&display=swap" rel="stylesheet">`; }

function cssFor(t) {
  const { F, P, S, accent, layout } = t;
  const set = (a) => `--bg:${a[0]};--bg2:${a[1]};--bg3:${a[2]};--text:${a[3]}`;
  const dk = P.dark, lt = P.light;
  const sc = F.scale || 1;
  return `
:root{--accent:${accent};--ink:${inkOn(accent, lt[0])};--onaccent:${onColor(accent)};--r:${S.r};--rb:${S.rb};--rs:${S.rs};${set(lt)};--muted:color-mix(in srgb,var(--text) 64%,transparent);--line:color-mix(in srgb,var(--text) 10%,transparent);--shadow:rgba(0,0,0,.14);color-scheme:light}
[data-mode="dark"]{${set(dk)};--ink:${inkOn(accent, dk[1])};--muted:color-mix(in srgb,var(--text) 68%,transparent);--line:color-mix(in srgb,var(--text) 11%,transparent);--shadow:rgba(0,0,0,.5);color-scheme:dark}
[data-mode="dark"] .map iframe{filter:invert(.92) hue-rotate(180deg) saturate(.7)}
*{box-sizing:border-box;margin:0;padding:0}html{scroll-behavior:smooth}
body{font-family:${F.body};background:var(--bg);color:var(--text);line-height:1.55;-webkit-font-smoothing:antialiased}
a{color:inherit;text-decoration:none}img{display:block;max-width:100%}
.wrap{max-width:1080px;margin:0 auto;padding:0 22px}
h1,h2,h3{overflow-wrap:break-word}
h1,h2,h3,.lp h1{font-family:${F.head};font-weight:${F.hw};letter-spacing:${F.ls || "-.02em"};line-height:1.08${F.upper ? ";text-transform:uppercase" : ""}}
.ann{background:var(--accent);color:var(--onaccent);text-align:center;font-weight:700;font-size:14px;padding:9px 16px}
.nav{position:sticky;top:0;z-index:20;background:color-mix(in srgb,var(--bg) 82%,transparent);backdrop-filter:blur(14px);border-bottom:1px solid var(--line)}
.nav .wrap{display:flex;align-items:center;justify-content:space-between;gap:16px;height:64px}
.brand{display:flex;align-items:center;gap:10px;font-weight:700;font-size:18px;font-family:${F.head}${F.upper ? ";text-transform:uppercase;letter-spacing:.02em" : ""}}.brand img{height:42px;width:auto;max-width:min(190px,40vw);border-radius:min(var(--rs),10px);object-fit:contain}.brand .mono{flex:none;width:40px;height:40px;border-radius:var(--rs);background:var(--accent);color:var(--onaccent);display:flex;align-items:center;justify-content:center;font-style:normal;font-size:20px;font-weight:800;letter-spacing:0}.brand .mono[hidden]{display:none}.brand.wide span{display:none}
.brand{min-width:0;white-space:nowrap}.brand span{min-width:0;overflow:hidden;text-overflow:ellipsis}.brand img{flex:none}.nav .right{flex:none}
.links{display:flex;gap:20px;font-size:14.5px;color:var(--muted);white-space:nowrap}.links a:hover{color:var(--text)}.links.many{gap:14px;font-size:13.5px}
.nav .right{display:flex;align-items:center;gap:10px}.nav .btn{padding:9px 14px;font-size:14px}
.tg{display:inline-flex;align-items:center;justify-content:center;width:38px;height:38px;border-radius:var(--rs);border:1px solid var(--line);background:var(--bg2);color:var(--text);cursor:pointer}.tg svg{width:17px;height:17px}.tg .sun{display:none}[data-mode="dark"] .tg .sun{display:block}[data-mode="dark"] .tg .moon{display:none}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;font-weight:700;font-size:15px;border-radius:var(--rb);padding:13px 20px;border:1px solid transparent;transition:transform .15s,opacity .15s;white-space:nowrap}
.btn:hover{transform:translateY(-1px)}.btn.p{background:var(--accent);color:var(--onaccent)}.btn.g{background:var(--bg2);border-color:var(--line);color:var(--text)}
.eyebrow{display:inline-flex;align-items:center;gap:8px;font-size:12.5px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--ink);margin-bottom:14px}
.open{display:inline-flex;align-items:center;gap:8px;font-size:14px;font-weight:600;padding:7px 12px;border-radius:999px;background:var(--bg3);margin-bottom:18px}.open i{width:8px;height:8px;border-radius:50%;background:#22C55E}.open.closed i{background:#EF4444}
.ctas{display:flex;gap:10px;flex-wrap:wrap}
.facts{display:flex;flex-wrap:wrap;gap:6px 18px;font-size:14.5px;color:var(--muted);margin-top:22px}.facts span,.facts a{display:inline-flex;align-items:center;gap:7px}.facts a:hover{text-decoration:underline}.facts svg{width:15px;height:15px;opacity:.8}
.hero{position:relative;overflow:hidden}
.hero.photo{color:#fff}.hero.photo .open{background:rgba(255,255,255,.12)}.hero.photo .facts{color:rgba(255,255,255,.72)}.hero.photo .eyebrow{color:#fff;opacity:.85}
.hero.photo .bg{position:absolute;inset:0;background:#000 center/cover no-repeat}.hero.photo .bg:after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.35) 0%,rgba(0,0,0,.15) 30%,rgba(0,0,0,.55) 62%,rgba(0,0,0,.92) 100%),linear-gradient(90deg,rgba(0,0,0,.45),rgba(0,0,0,0) 60%)}
.hero.photo .btn.g{background:rgba(255,255,255,.12);border-color:rgba(255,255,255,.22);color:#fff;backdrop-filter:blur(8px)}
.hero.photo h1{text-shadow:0 2px 24px rgba(0,0,0,.35)}.hero.photo p{color:rgba(255,255,255,.82)}
.hero p{font-size:clamp(17px,2vw,21px);max-width:52ch;margin:16px 0 28px;color:var(--muted)}
${layout === "classic" ? `.hero{min-height:min(88vh,780px);display:flex;align-items:flex-end}.hero .wrap{position:relative;padding-top:150px;padding-bottom:64px;width:100%}.hero h1{font-size:clamp(${42 * sc}px,${7.4 * sc}vw,${86 * sc}px);max-width:13ch}` : ""}
${layout === "editorial" ? `.hero{background:radial-gradient(900px 520px at 80% 0%,color-mix(in srgb,var(--accent) 12%,transparent),transparent 70%)}
.hero .wrap{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.08fr);gap:56px;align-items:center;padding-top:56px;padding-bottom:64px;min-height:min(78vh,640px)}
.hero h1{font-size:clamp(${40 * sc}px,${6.2 * sc}vw,${76 * sc}px);max-width:12ch}.hero p{max-width:46ch;margin:16px 0 26px}
.hero .img{aspect-ratio:4/3;border-radius:var(--r);background:var(--bg3) center/cover no-repeat;box-shadow:0 30px 80px var(--shadow);position:relative}.hero .img:after{content:"";position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 0 1px rgba(255,255,255,.18)}
@media(max-width:820px){.hero .wrap{grid-template-columns:1fr;gap:26px;padding-top:28px;min-height:0}.hero .img{order:-1;aspect-ratio:16/10}}` : ""}
${layout === "bold" ? `.hero{min-height:min(92vh,820px);display:flex;align-items:center;text-align:center}.hero .wrap{position:relative;padding:120px 22px 90px;width:100%;display:flex;flex-direction:column;align-items:center}
.hero.photo .bg:after{background:linear-gradient(180deg,rgba(0,0,0,.55),rgba(0,0,0,.35) 40%,rgba(0,0,0,.8))}
.hero h1{font-size:clamp(${54 * sc}px,${10 * sc}vw,${128 * sc}px);line-height:.98;max-width:12ch;letter-spacing:${F.upper ? ".01em" : "-.035em"}}.hero p{margin-left:auto;margin-right:auto;font-size:clamp(18px,2.2vw,23px)}.hero .ctas{justify-content:center}.hero .facts{justify-content:center}
h2{font-size:clamp(31px,4.2vw,48px)}.wrap{max-width:1140px}` : ""}
${layout === "minimal" ? `.hero{text-align:center}.hero .wrap{max-width:820px;padding-top:88px;padding-bottom:40px;display:flex;flex-direction:column;align-items:center}
.hero .logo{width:96px;height:96px;border-radius:var(--rs);object-fit:cover;margin-bottom:26px;box-shadow:0 12px 40px var(--shadow)}
.hero h1{font-size:clamp(${38 * sc}px,${5.6 * sc}vw,${68 * sc}px);max-width:16ch}.hero p{margin-left:auto;margin-right:auto;font-size:clamp(17px,2vw,20px);max-width:48ch}.hero .ctas,.hero .facts{justify-content:center}
.strip{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;max-width:1080px;margin:28px auto 0;padding:0 22px}.strip div{aspect-ratio:4/3;border-radius:var(--r);background:var(--bg3) center/cover no-repeat}.strip div:only-child{grid-column:1/-1;aspect-ratio:21/9}
section .wrap{max-width:860px}.menu{columns:2 300px}@media(max-width:820px){.strip{grid-template-columns:1fr 1fr}.strip div:nth-child(3){display:none}}` : ""}
${layout === "gallery" ? `.hero .wrap{padding-top:56px;padding-bottom:0;max-width:1140px}.hero h1{font-size:clamp(${40 * sc}px,${6 * sc}vw,${74 * sc}px);max-width:14ch}
.hero .top{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,.8fr);gap:40px;align-items:end;margin-bottom:32px}.hero .top .side{padding-bottom:6px}
.mosaic{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));grid-auto-rows:150px;gap:10px;margin-bottom:0}.mosaic div{border-radius:var(--r);background:var(--bg3) center/cover no-repeat}.mosaic div:first-child{grid-column:span 2;grid-row:span 2}
.hero+section{padding-top:64px}.wrap{max-width:1140px}@media(max-width:820px){.hero .top{grid-template-columns:1fr;gap:10px}.mosaic{grid-template-columns:1fr 1fr;grid-auto-rows:120px}.mosaic div:nth-child(n+5){display:none}}` : ""}
section{padding:64px 0}section.alt{background:var(--bg2)}
h2{font-size:clamp(28px,4vw,42px);margin-bottom:10px}${layout === "bold" ? "h2{font-size:clamp(31px,4.2vw,48px)}" : ""}.sub{color:var(--muted);font-size:17px;max-width:60ch;margin-bottom:34px}
/* Offers and specials (Dec 28, 2026). They get smaller as more are added: one is a slim banner, then two to a row; an odd one out
   leads as a banner, so a row is never half empty; five or more turn smaller again. */
.dl{display:grid;gap:14px;margin-top:22px;grid-template-columns:repeat(2,minmax(0,1fr));--w:168px;--h:168px}.dl.sm{--w:124px;--h:124px}
.dc{position:relative;display:grid;grid-template-columns:var(--w) minmax(0,1fr);min-height:var(--h);border-radius:var(--r);overflow:hidden;background:var(--bg2);border:1px solid var(--line);transition:border-color .15s,transform .15s}.alt .dc{background:var(--bg)}
.dc:hover{border-color:color-mix(in srgb,var(--accent) 55%,var(--line));transform:translateY(-2px)}
.dp{background:var(--bg3) center/cover no-repeat;min-height:100%}
.dp.big{position:relative;overflow:hidden;display:grid;place-items:center;text-align:center;color:var(--onaccent);background:radial-gradient(130% 130% at 100% 0%,rgba(255,255,255,.24),transparent 55%),radial-gradient(100% 130% at 0% 100%,rgba(0,0,0,.26),transparent 60%),var(--accent)}
.dp.big b{font-family:${F.head};font-weight:${F.hw};font-size:min(34px,calc(var(--w)*1.4/var(--l)));line-height:1;letter-spacing:-.02em;white-space:nowrap}
.dt{display:flex;flex-direction:column;justify-content:center;align-items:flex-start;gap:7px;padding:18px 22px;min-width:0}.dl.sm .dt{padding:14px 18px;gap:5px}
.dk{display:flex;flex-wrap:wrap;gap:6px}.dk span{font-size:12.5px;font-weight:700;line-height:1.2;padding:5px 10px;border-radius:999px;background:var(--bg3);color:var(--text)}.dk .hot{background:color-mix(in srgb,var(--accent) 16%,transparent);color:var(--ink)}
.dc h3{font-size:21px;line-height:1.18;margin:0;overflow-wrap:break-word}.dl.sm h3{font-size:18px}.dc h3 em{font-style:normal;color:var(--ink);white-space:nowrap}
.dc p{color:var(--muted);font-size:15px;line-height:1.4;margin:0}.dl.sm p{font-size:14px}
.da{font-size:14.5px;font-weight:700;color:var(--ink)}.da::before{content:"";position:absolute;inset:0;border-radius:inherit}.da:focus-visible{outline:0}.dc:has(.da:focus-visible){outline:3px solid var(--accent);outline-offset:3px}.da::after{content:" →"}
@media(min-width:821px){
.dl .lead{grid-column:1/-1;grid-template-columns:var(--w) minmax(0,1fr) auto;--w:300px;--h:200px}.dl.sm .lead{--w:248px;--h:156px}
.lead .dt{padding:22px 32px;gap:9px}.lead h3{font-size:clamp(25px,2.6vw,32px)!important}.lead p{font-size:16.5px!important}.lead .dp.big b{font-size:min(56px,calc(var(--w)*1.4/var(--l)))}
.lead .da{align-self:center;margin-right:32px;padding:13px 20px;border-radius:var(--rb);font-size:15px;background:var(--accent);color:var(--onaccent)}.lead .da.soft{background:none;color:var(--text);border:1px solid var(--line)}.lead .da::after{content:none}}
@media(min-width:821px) and (max-width:1000px){.dl{--w:132px}.dl .lead{--w:230px}}
@media(max-width:820px){.dl{grid-template-columns:minmax(0,1fr);gap:10px;--w:118px;--h:118px}.dl.sm{--w:96px;--h:96px}.dt,.dl.sm .dt{padding:14px 16px}.dc h3{font-size:19px}.dc .da{margin-top:2px}.lead .dp{grid-row:1/span 2}.lead .dt{padding-bottom:4px;justify-content:flex-end}.lead .da{grid-column:2;padding:2px 16px 14px;align-self:start}#feed[data-empty] .fde{margin-top:14px;font-weight:600;color:var(--text)!important}}
/* Sections that are mostly words (Dec 28, 2026): the title on the left, the content on the right, on the same edges as the rest of the page. */
.duo{display:grid;grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr);gap:28px 64px;align-items:start}.duo h2,.jn h2{font-size:clamp(28px,3.3vw,42px)}.duo h2{margin:0}.duo .sub{margin:14px 0 0}.duo .big{font-size:clamp(17px,1.6vw,20px);line-height:1.6;color:var(--muted);margin:0;max-width:62ch}
@media(max-width:820px){.duo{grid-template-columns:minmax(0,1fr);gap:18px}}
.hw{list-style:none;margin:26px 0 0;padding:0;display:grid;gap:18px;counter-reset:hw}.hw li{counter-increment:hw;display:grid;grid-template-columns:34px minmax(0,1fr);gap:14px;align-items:start}.hw li::before{content:counter(hw);width:34px;height:34px;border-radius:50%;display:grid;place-items:center;font-weight:800;font-size:15px;background:color-mix(in srgb,var(--accent) 16%,transparent);color:var(--ink)}.hw b{display:block;font-size:16.5px}.hw span{color:var(--muted);font-size:15px;line-height:1.45}
.block{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:48px;align-items:center}.block.noimg{grid-template-columns:minmax(0,1fr);max-width:760px}.block .im{aspect-ratio:4/3;border-radius:var(--r);background:var(--bg3) center/cover no-repeat;box-shadow:0 24px 60px var(--shadow)}.block.right .im{order:2}.block p{color:var(--muted);font-size:17px;white-space:pre-line;max-width:60ch}@media(max-width:820px){.block{grid-template-columns:1fr;gap:22px}.block.right .im{order:-1}}
.featured{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin-bottom:34px}
.fi{border-radius:var(--r);overflow:hidden;background:var(--bg2);border:1px solid var(--line)}.fi img{aspect-ratio:4/3;width:100%;object-fit:cover}.fi div{padding:14px 16px;display:flex;justify-content:space-between;gap:10px;font-weight:600}.fi span{color:var(--ink)}
.menu{columns:3 300px;column-gap:48px;column-fill:balance}.cat{margin:0 0 36px}.cat.whole,.cat .keep{display:inline-block;width:100%;vertical-align:top;break-inside:avoid}.it{break-inside:avoid;-webkit-column-break-inside:avoid}
.cat h3{font-size:14px;letter-spacing:.14em;text-transform:uppercase;color:var(--ink);padding-bottom:10px;border-bottom:1px solid var(--line);margin-bottom:6px;font-family:${F.body};font-weight:700}
.it{display:grid;grid-template-columns:1fr auto;gap:4px 16px;padding:12px 0;border-bottom:1px dashed var(--line)}.cat>.it:last-child,.keep:last-child .it{border-bottom:0}
.it b{font-weight:600;font-size:16px}.it em{font-style:normal;font-weight:700;white-space:nowrap}.it p{grid-column:1 / -1;color:var(--muted);font-size:14px;margin-top:-2px}
${layout === "bold" ? ".menu{columns:2 360px}.it b{font-size:18px}.it em{font-size:17px}" : ""}
.it.ph{grid-template-columns:64px minmax(0,1fr) auto;grid-template-rows:auto 1fr;column-gap:14px}.it.ph .th{grid-row:1 / span 2;align-self:start}.it.ph p{grid-column:2 / -1}.it.ph:not(:has(p)) b,.it.ph:not(:has(p)) em{align-self:center;grid-row:1 / span 2}
.th{display:block;padding:0;border:0;background:var(--bg3);border-radius:var(--rs);overflow:hidden;cursor:zoom-in;width:64px;height:64px}.th img{width:100%;height:100%;object-fit:cover}.th:focus-visible,.mc:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.mcards .cat{margin:0 0 44px}.mcards .cat h3{margin-bottom:16px}.mgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:14px}
.mc{display:flex;flex-direction:column;text-align:left;padding:0;font:inherit;color:inherit;background:var(--bg2);border:1px solid var(--line);border-radius:var(--r);overflow:hidden;cursor:zoom-in;min-width:0}section.alt .mc{background:var(--bg)}.mc img{width:100%;aspect-ratio:4/3;object-fit:cover;background:var(--bg3)}.mc>span{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 12px;padding:14px 16px}.mc b{font-size:16.5px;font-weight:600;overflow-wrap:anywhere}.mc em{font-style:normal;font-weight:700}.mc small{grid-column:1 / -1;color:var(--muted);font-size:14px;line-height:1.45}
.mrest{columns:2 300px;column-gap:48px;margin-top:10px}.mgrid + .mrest{margin-top:16px}
.mix{display:grid;grid-template-columns:var(--pw) minmax(0,1fr);gap:0 40px;align-items:start}.mix .mrest{columns:auto;margin-top:-12px}@media(max-width:820px){.mix{display:block}.mix .mrest{margin-top:8px}}
.lb{border:0;padding:0;margin:auto;background:var(--bg2);color:var(--text);border-radius:var(--r);overflow:hidden;width:min(560px,calc(100vw - 32px));max-height:calc(100vh - 32px)}.lb::backdrop{background:rgba(0,0,0,.78)}.lb img{width:100%;max-height:62vh;object-fit:cover}.lb div{padding:18px 20px 20px;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 14px}.lb b{font-size:20px;font-family:${F.head};overflow-wrap:anywhere}.lb em{font-style:normal;font-weight:700;font-size:18px}.lb p{grid-column:1 / -1;color:var(--muted)}.lb p:empty,.lb em:empty{display:none}.lb button{position:absolute;top:12px;right:12px;width:40px;height:40px;border:0;border-radius:50%;background:rgba(0,0,0,.62);color:#fff;font-size:22px;line-height:1;cursor:pointer}
.hb{display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;margin:-13px -8px -13px 0;padding:0;border:0;background:none;color:#E0457B;vertical-align:middle;cursor:pointer}.hb svg{width:19px;height:19px}.hb:hover svg{transform:scale(1.12)}.mcw{position:relative;display:flex;min-width:0}.mcw .mc{flex:1}.mcw .hb{position:absolute;top:10px;right:10px;margin:0;border-radius:50%;background:rgba(255,255,255,.95);box-shadow:0 2px 8px rgba(0,0,0,.25)}
.hnote{display:flex;gap:8px;align-items:center;color:var(--muted);font-size:14px;margin:-6px 0 22px}.hnote svg{width:16px;height:16px;color:#E0457B;flex:none}
.hs{max-width:420px}.hs h3{margin:0;font-size:21px;font-family:${F.head};overflow-wrap:anywhere;padding-right:44px}.lb.hs>div{display:block;padding:22px}.hs ul{list-style:none;margin:16px 0;padding:0;border:1px solid var(--line);border-radius:calc(var(--r)*.7);overflow:hidden}.hs li{display:flex;gap:10px;align-items:center;padding:14px 16px;font-weight:700;font-size:16px}.hs li+li{border-top:1px solid var(--line)}.hs li svg{width:18px;height:18px;color:#E0457B;flex:none}.hs li i{font-style:normal;font-weight:500;color:var(--muted);margin-left:auto;font-size:14px;text-align:right}.hs p a{color:inherit;font-weight:700}.hs p+p{margin-top:8px}.hs p{font-size:14px;line-height:1.5}
.fdh{display:flex;flex-wrap:wrap;gap:14px 24px;align-items:center;justify-content:space-between;margin:18px 0 22px}.fdh .rating{margin:0}#feed[data-empty] .fdh{margin:12px 0 0}@media(min-width:821px){#feed[data-empty]>.wrap{display:grid;grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr);column-gap:64px;grid-template-rows:auto auto 1fr}#feed[data-empty]>.wrap>*{grid-column:1}#feed[data-empty] .fdc,#feed[data-empty] .fd{display:none}#feed[data-empty] .fde{grid-column:2;grid-row:1/span 2;align-self:end;font-size:clamp(18px,1.8vw,22px);font-weight:600;color:var(--text)!important}#feed[data-empty] .fdf{grid-column:2;grid-row:3;margin-top:14px;align-self:start}}#feed[data-empty] h2{font-size:clamp(28px,3.3vw,42px)}.fdlive{display:inline-flex;align-items:center;gap:8px;font-size:14px;color:var(--muted)}.fdlive i{width:8px;height:8px;border-radius:50%;background:#22C55E;animation:fdp 2s infinite}@keyframes fdp{50%{opacity:.35}}
.fdc{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:20px}.fdc button,.fdm{min-height:44px;padding:9px 18px;border-radius:999px;border:1px solid var(--line);background:none;color:var(--text);font:inherit;font-size:14.5px;font-weight:600;cursor:pointer}.fdc button[aria-pressed=true]{background:var(--text);color:var(--bg);border-color:var(--text)}
.fd{columns:3;column-gap:14px}.fc{break-inside:avoid;-webkit-column-break-inside:avoid;background:var(--bg2);border:1px solid var(--line);border-radius:var(--r);overflow:hidden;margin-bottom:14px;color:var(--text)}.alt .fc{background:var(--bg)}.fc[hidden]{display:none}.fc.new{animation:fdn .5s ease-out}@keyframes fdn{from{opacity:0;transform:translateY(-10px)}}
.fd.strip{columns:auto;display:flex;gap:14px;overflow-x:auto;scroll-snap-type:x mandatory;padding-bottom:12px;align-items:flex-start}.fd.strip .fc{flex:0 0 min(300px,82vw);scroll-snap-align:start;margin:0}.fd.strip .fm img{aspect-ratio:4/5}
.fm{position:relative;display:block;width:100%;padding:0;border:0;background:var(--bg3);cursor:zoom-in;font:inherit}.fm img{display:block;width:100%;max-height:520px;object-fit:cover}.fm .pl{position:absolute;inset:0;margin:auto;width:56px;height:56px;border-radius:50%;background:rgba(0,0,0,.6);color:#fff;display:grid;place-items:center}.fm .pl svg{width:24px;height:24px}.fm .nop{display:block;aspect-ratio:4/5;background:linear-gradient(160deg,#2a2a2a,#101010)}
.fb{position:absolute;top:10px;left:10px;padding:5px 11px;border-radius:999px;background:rgba(0,0,0,.72);color:#fff;font-size:12.5px;font-weight:700}.fb.st{background:linear-gradient(90deg,#B4460A,#C2255C)}
.ft{padding:14px 16px 16px}.ft .s{color:var(--ink);letter-spacing:2px;font-size:15px}.ft p{font-size:15.5px;line-height:1.5;margin:6px 0 10px;overflow-wrap:anywhere;white-space:pre-line}.fw{display:flex;align-items:center;gap:9px;font-size:13.5px;color:var(--muted);min-width:0}.fw img,.fw .av{width:28px;height:28px;border-radius:50%;object-fit:cover;flex:none}.fw .av{display:grid;place-items:center;background:var(--bg3);color:var(--text);font-weight:700;font-size:13px}.fw b{color:var(--text);font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.fw a{color:inherit;min-width:0;overflow:hidden;text-overflow:ellipsis}.fw time{margin-left:auto;white-space:nowrap}.fv{display:inline-flex;align-items:center;gap:5px;font-size:12.5px;font-weight:700;color:#fff;background:#15803D;border-radius:999px;padding:4px 11px 4px 8px;margin:2px 0 12px}.fv svg{width:15px;height:15px}.fv.bk{color:var(--muted);background:none;border:1px solid var(--line);padding:3px 10px;font-weight:600}.fc.vf{border-color:#16A34A;box-shadow:inset 0 3px 0 #16A34A}.fdc button.vf{border-color:#16A34A;display:inline-flex;align-items:center;gap:6px}.fdc button.vf[hidden]{display:none}.fdc button.vf svg{width:16px;height:16px;color:#16A34A}.fdc button.vf[aria-pressed=true]{background:#15803D;border-color:#15803D;color:#fff}.fdc button.vf[aria-pressed=true] svg{color:#fff}
.fr{margin-top:12px;padding:10px 12px;border-left:3px solid var(--accent);background:var(--bg3);border-radius:6px;font-size:14px;overflow-wrap:anywhere}.fr b{display:block;font-size:12.5px;margin-bottom:2px}.fdf{display:flex;flex-wrap:wrap;gap:12px 18px;align-items:center;margin-top:22px}.fdf p{flex:1 1 280px;font-size:13px;color:var(--muted);line-height:1.5}.fdf p a{color:inherit;text-decoration:underline}
.lb.fl{width:min(520px,calc(100vw - 32px))}.lb.fl img,.lb.fl video{width:100%;max-height:74vh;object-fit:contain;background:#000;display:block}.lb.fl button{z-index:2}
@media(max-width:900px){.fd{columns:2}}@media(max-width:600px){.fd{columns:1}.fdc button{padding:9px 14px}}@media(prefers-reduced-motion:reduce){.fdlive i,.fc.new{animation:none}}
.tvt{display:flex;gap:10px;align-items:center;justify-content:center;padding:11px 16px;background:#B91C1C;color:#fff;font-weight:700;font-size:14.5px;text-align:center}.tvt[hidden]{display:none}.tvt i,.tvn i{width:9px;height:9px;border-radius:50%;background:#fff;flex:none;animation:fdp 1.6s infinite}
.tvf{position:relative;aspect-ratio:16/9;max-width:980px;border-radius:18px;overflow:hidden;background:#050505;border:10px solid #17171A;box-shadow:0 24px 70px rgba(0,0,0,.35),0 0 0 1px rgba(255,255,255,.08)}.tvf iframe{position:absolute;inset:0;width:100%;height:100%;border:0;background:#050505}.tvf[hidden]{display:none}.tvf:fullscreen{border:0;border-radius:0;max-width:none}
.tvp{position:absolute;inset:0;width:100%;height:100%;padding:16px;border:0;background:#0c0c0e center/cover;color:#fff;font:inherit;cursor:pointer;display:grid;place-items:center;text-align:center}.tvp::before{content:"";position:absolute;inset:0;background:radial-gradient(rgba(0,0,0,.45),rgba(0,0,0,.82))}.tvp>span{position:relative;display:grid;gap:12px;justify-items:center;max-width:100%}.tvp .pb{width:78px;height:78px;border-radius:50%;background:var(--accent);color:var(--onaccent);display:grid;place-items:center}.tvp:hover .pb{transform:scale(1.06)}.tvp .pb svg{width:34px;height:34px}.tvp b{font-size:clamp(17px,2.6vw,27px);line-height:1.25;overflow-wrap:anywhere}.tvn{display:inline-flex;align-items:center;gap:8px;padding:6px 13px;border-radius:999px;background:#B91C1C;color:#fff;font-size:13px;font-weight:700}.tvn.on{background:rgba(255,255,255,.18)}.tvp small{display:none;font-size:15px;line-height:1.45;color:rgba(255,255,255,.78);max-width:36ch}.tvw{position:relative}.tvf.off{aspect-ratio:auto;height:200px;max-width:none;border-width:1px;border-color:var(--line);border-radius:var(--r);box-shadow:none}.off .tvp{cursor:default;padding:0 32px;place-items:center start;text-align:left}.off .tvp::before{background:linear-gradient(90deg,rgba(0,0,0,.9) 0%,rgba(0,0,0,.72) 45%,rgba(0,0,0,.35) 100%)}.off .tvp>span{justify-items:start;gap:9px}@media(min-width:821px){.tvf.off+.tvb{position:absolute;right:32px;top:0;height:200px;margin:0}.tvf.off+.tvb a{background:#fff;color:#111;border-color:#fff}}.off .pb{display:none}.off .tvp small{display:block}.off .tvn{background:rgba(255,255,255,.16)}.off .tvn i{animation:none;background:#A1A1AA}
.tvb{display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin-top:18px;color:var(--muted);font-size:14px}.tvb button[hidden]{display:none}.tvu{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px;margin-top:22px}.tvu:empty{display:none}.tvu div{padding:16px 18px;background:var(--bg2);border:1px solid var(--line);border-radius:var(--r)}.alt .tvu div{background:var(--bg)}.tvu small{color:var(--ink);font-weight:700;font-size:13px}.tvu b{display:block;margin-top:4px;font-size:16.5px;overflow-wrap:anywhere}
@media(max-width:600px){.tvf{border-width:6px;border-radius:14px}.tvf.off{height:190px}.off .tvp{padding:0 20px}.tvp .pb{width:60px;height:60px}.tvp .pb svg{width:26px;height:26px}}@media(prefers-reduced-motion:reduce){.tvt i,.tvn i{animation:none}}
[hidden]{display:none!important}.tvf{margin-top:20px}.jn{display:grid;grid-template-columns:1fr 1fr;gap:40px;align-items:start}.jn>div{min-width:0}.jo{padding:16px 18px;border:2px dashed var(--accent);border-radius:var(--r);margin:18px 0}.jo small{display:block;color:var(--muted);font-size:13.5px;margin-top:4px;line-height:1.45}.jo b{font-size:20px;overflow-wrap:anywhere}.jr{list-style:none;margin:18px 0 0;padding:0}.jr li{display:flex;gap:10px;justify-content:space-between;padding:12px 0;border-bottom:1px solid var(--line);font-weight:600}.jr li span:first-child{min-width:0;overflow-wrap:anywhere}.jr em{font-style:normal;color:var(--muted);font-weight:500;white-space:nowrap}
.jf{background:var(--bg2);border:1px solid var(--line);border-radius:var(--r);padding:24px;display:grid;gap:14px}.alt .jf{background:var(--bg)}.jf label{display:grid;gap:6px;font-weight:600;font-size:14.5px}.jf input:not([type=checkbox]){width:100%;min-height:50px;padding:12px 14px;border:1px solid color-mix(in srgb,var(--text) 32%,transparent);border-radius:10px;background:var(--bg);color:var(--text);font:inherit;font-size:16px;font-weight:400}.jf label.ck{display:flex;gap:11px;align-items:flex-start;font-weight:400;font-size:14px;line-height:1.45;color:var(--muted)}.jf .ck input{width:20px;height:20px;flex:none;margin:0;accent-color:var(--accent)}.jf .ck a{color:inherit;text-decoration:underline}.jf .btn{border:0;font:inherit;font-weight:700;cursor:pointer;justify-content:center;width:100%}.jf .btn:disabled{opacity:.6}.je{color:#DC2626;font-weight:600;font-size:14.5px;margin:0}.je:empty{display:none}.jf .hp{position:absolute;left:-9999px}.jd h3{margin:0 0 8px;font-size:24px;font-family:${F.head}}.jd .cd{font-size:30px;font-weight:800;letter-spacing:.12em;padding:14px;text-align:center;border:2px dashed var(--accent);border-radius:12px;margin:14px 0}.jd p{color:var(--muted);line-height:1.5}
@media(max-width:800px){.jn{grid-template-columns:minmax(0,1fr);gap:24px}}
${t.book ? bookCss(F.head) : ""}@media(max-width:520px){.mgrid{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.mc>span{grid-template-columns:minmax(0,1fr);padding:11px 12px}.mc b{font-size:15px}.mc small{font-size:13px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}}
.gallery{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}.gallery img{aspect-ratio:1;object-fit:cover;border-radius:var(--rs);width:100%}.gallery img:first-child{grid-column:span 2;grid-row:span 2}
.reviews{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px}
.rv{background:var(--bg2);border:1px solid var(--line);border-radius:var(--r);padding:22px}.rv .st{color:var(--ink);letter-spacing:2px;font-size:14px;margin-bottom:10px}.rv p{font-size:15.5px;margin-bottom:12px}.rv small{color:var(--muted)}.rv p{overflow-wrap:anywhere}.rr{margin-top:12px;padding-top:12px;border-top:1px solid var(--line);font-size:14.5px;overflow-wrap:anywhere}
.rating{display:flex;align-items:center;gap:12px;margin-bottom:28px}.rating b{font-size:40px;letter-spacing:-.03em;line-height:1}.rating .st{color:var(--ink);letter-spacing:2px}.rating small{color:var(--muted);display:block}
.events{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px}.ev{background:var(--bg2);border:1px solid var(--line);border-radius:var(--r);overflow:hidden}.ev img{aspect-ratio:16/9;object-fit:cover;width:100%}.ev div{padding:16px 18px}.ev small{color:var(--ink);font-weight:700;letter-spacing:.06em;text-transform:uppercase;font-size:12px}.ev b{display:block;font-size:17px;margin:4px 0 6px}.ev p{color:var(--muted);font-size:14.5px}
.visit{display:grid;grid-template-columns:1fr 1fr;gap:40px;align-items:stretch}.hours{display:grid;gap:0}.hours div{display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--line);font-size:15.5px}.hours div.today{font-weight:700;color:var(--ink)}.hours span{color:var(--muted)}.hours .today span{color:inherit}
.info p{margin-bottom:10px;font-size:16px}.info a{border-bottom:1px solid var(--line)}.map{min-height:320px;border-radius:var(--r);overflow:hidden;border:1px solid var(--line);background:var(--bg3)}.map iframe{width:100%;height:100%;border:0}
.faq{border-top:1px solid var(--line)}.faq details{border-bottom:1px solid var(--line)}.faq summary{cursor:pointer;list-style:none;padding:17px 0;font-weight:600;font-size:17px;display:flex;align-items:center;justify-content:space-between;gap:16px}.faq summary::-webkit-details-marker{display:none}.faq summary:after{content:"+";color:var(--ink);font-weight:700;font-size:20px;line-height:1}.faq details[open] summary:after{content:"–"}.faq p{color:var(--muted);padding:0 0 16px;font-size:15.5px;max-width:64ch}
footer{border-top:1px solid var(--line);padding:34px 0;color:var(--muted);font-size:14px}footer .wrap{display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;align-items:center}
.soc{display:flex;gap:10px;flex-wrap:wrap}.soc a{width:44px;height:44px;border-radius:50%;border:1px solid var(--line);background:var(--bg2);color:var(--text);display:grid;place-items:center;transition:background .15s,color .15s}.soc a:hover{background:var(--accent);color:var(--onaccent);border-color:transparent}.soc svg{width:19px;height:19px}.soc.one a,.alt .soc.one a{background:var(--sc);color:var(--so)}.soc.brand a,.alt .soc.brand a{border:0;color:#fff}.soc.brand a:hover,.soc.one a:hover{filter:brightness(1.12)}.soc.brand [data-n=instagram],.alt .soc.brand [data-n=instagram]{background:radial-gradient(circle at 28% 108%,#FDD074 0,#FA8A3C 22%,#E1306C 48%,#A033B8 74%,#5458D6 100%)}.soc.brand [data-n=facebook],.alt .soc.brand [data-n=facebook]{background:#1877F2}.soc.brand :is([data-n=tiktok],[data-n=x]),.alt .soc.brand :is([data-n=tiktok],[data-n=x]){background:#000}[data-mode="dark"] .soc.brand :is([data-n=tiktok],[data-n=x]){background:#fff;color:#000}.alt .soc a{background:var(--bg)}.visit .soc{margin-top:20px}
footer .pw{display:inline-flex;align-items:center;gap:8px;color:var(--muted)}footer .pw img{width:18px;height:18px}footer .pw b{color:var(--text)}
.preview{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);background:#F27D26;color:#fff;font-weight:700;font-size:13px;padding:8px 14px;border-radius:999px;z-index:30;box-shadow:0 10px 30px rgba(0,0,0,.3)}
.bar{display:none}
@media(max-width:1000px){.links{display:none}}
@media(max-width:820px){.links{display:none}.nav .right .btn{display:none}.featured{grid-template-columns:1fr}.gallery{grid-template-columns:repeat(2,1fr)}.visit{grid-template-columns:1fr}section{padding:52px 0}
.bar{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:8px;position:fixed;left:0;right:0;bottom:0;z-index:25;padding:10px 12px calc(10px + env(safe-area-inset-bottom));background:color-mix(in srgb,var(--bg) 88%,transparent);backdrop-filter:blur(14px);border-top:1px solid var(--line)}.bar .btn{padding:12px 10px;font-size:14px}body.hasbar{padding-bottom:76px}.preview{bottom:84px}}
`;
}

function render(d, { canonical, preview, designing }) {
  const v = d.venue, s = d.site, c = s.content || {}, th = s.theme || {}, on = Object.assign({ menu: true, specials: true, gallery: true, reviews: true, events: true, order: true, join: true, hours: true, map: true }, s.sections || {});
  // Sites v4: every visual decision comes from tokens(); visitors can still flip light/dark (remembered on their device).
  const T = tokens(s, v);
  const { accent, mode, autoMode, layout } = T;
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
  const featured = T.menuStyle === "auto" ? d.menu.flatMap((cat) => (cat.items || []).filter((i) => i.is_featured && i.image_url)).slice(0, 3) : [];
  if (featured.length < 3) featured.length = 0; // a strip of one or two leaves a hole; those photos still show in the list
  // Dec 28, 2026: "what Google reads" — search phrases and FAQs written in Biz (Website → Words → Write it for me).
  const keywords = String(c.keywords || "").split(",").map((k) => k.trim()).filter(Boolean).slice(0, 12);
  let faq = [];
  try { faq = (JSON.parse(c.faq || "[]") || []).filter((f) => f && f.q && f.a).slice(0, 8); } catch { faq = []; }

  const booking = on.book === true && d.book ? d.book : null, bookWord = booking && booking.tables ? "Reserve a table" : "Book online";
  T.book = !!booking;
  const ctas = [];
  if (booking) ctas.push(`<a class="btn p" href="#book">${bookWord}</a>`);
  if (on.order && d.links.order) ctas.push(`<a class="btn ${ctas.length ? "g" : "p"}" href="${esc(d.links.order)}">Order online</a>`);
  if (on.join) ctas.push(`<a class="btn ${ctas.length ? "g" : "p"}" href="#join">Join rewards</a>`);
  if (c.cta_url && c.cta_label) ctas.push(`<a class="btn g" href="${href(c.cta_url)}">${esc(c.cta_label)}</a>`);
  if (tel) ctas.push(`<a class="btn g" href="tel:${esc(tel)}">Call</a>`);
  if (place && on.map) ctas.push(`<a class="btn g" href="https://www.google.com/maps/search/?api=1&query=${mapsQ}" target="_blank" rel="noopener">Directions</a>`);

  // Phone: a fixed bar with the three things a guest actually does on a phone.
  const bar = [];
  if (booking) bar.push(`<a class="btn p" href="#book">Book</a>`);
  if (on.order && d.links.order) bar.push(`<a class="btn ${bar.length ? "g" : "p"}" href="${esc(d.links.order)}">Order</a>`);
  if (tel) bar.push(`<a class="btn g" href="tel:${esc(tel)}">Call</a>`);
  if (place && on.map) bar.push(`<a class="btn g" href="https://www.google.com/maps/search/?api=1&query=${mapsQ}" target="_blank" rel="noopener">Directions</a>`);

  const navBlocks = (Array.isArray(c.blocks) ? c.blocks : []).filter((b) => b && b.title && b.in_nav).slice(0, 2).map((b, i) => ["#" + (b.id || "s" + i), String(b.title).slice(0, 18)]);
  const nav = [Array.isArray(d.offers) && d.offers.length && ["#offers", "Offers"], booking && ["#book", booking.tables ? "Reserve" : "Book"], on.bartv === true && ["#bartv", "BarTV"], on.menu && d.menu.length && ["#menu", "Menu"], on.specials && d.specials.length && ["#specials", "Specials"], on.events && d.events.length && ["#events", "Events"],
    on.gallery && d.gallery.length && ["#gallery", "Photos"], d.feed && ["#feed", "Live"], !(d.feed && d.feed.reviews) && on.reviews && d.reviews.length && ["#reviews", "Reviews"], ...navBlocks, on.join && ["#join", "Rewards"], faq.length && ["#faq", "FAQ"], on.hours && ["#visit", "Visit"]].filter(Boolean);

  const ld = {
    "@context": "https://schema.org",
    "@type": /restaurant|bar|pub|cafe|café|bistro|grill|kitchen|pizza|sushi|taco|brew/i.test(`${v.category} ${v.business_type}`) ? (/bar|pub|brew|lounge|club/i.test(`${v.category} ${v.business_type}`) ? "BarOrPub" : "Restaurant") : "LocalBusiness",
    name, url: canonical, image: hero || undefined, telephone: v.phone || undefined, description: desc,
    address: place ? { "@type": "PostalAddress", streetAddress: v.address || undefined, addressLocality: v.city || undefined, addressRegion: v.province || undefined, postalCode: v.postal_code || undefined, addressCountry: v.country || undefined } : undefined,
    geo: v.lat && v.lng ? { "@type": "GeoCoordinates", latitude: v.lat, longitude: v.lng } : undefined,
    openingHoursSpecification: schemaHours(v.hours),
    aggregateRating: v.rating && v.review_count ? { "@type": "AggregateRating", ratingValue: v.rating, reviewCount: v.review_count } : undefined,
    sameAs: [...socialList(c, v).map((n) => n.url), v.website].filter(Boolean),
    keywords: keywords.length ? keywords.join(", ") : undefined,
    servesCuisine: v.cuisine || undefined,
    priceRange: v.price_range || undefined,
    menu: on.menu && d.menu.length ? `${canonical}#menu` : undefined,
    potentialAction: on.order && d.links.order ? { "@type": "OrderAction", target: d.links.order, deliveryMethod: "http://purl.org/goodrelations/v1#DeliveryModePickUp" } : undefined,
    hasMenu: on.menu && d.menu.length ? { "@type": "Menu", hasMenuSection: d.menu.map((cat) => ({ "@type": "MenuSection", name: cat.name, hasMenuItem: (cat.items || []).map((i) => ({ "@type": "MenuItem", name: i.name, description: i.description || undefined, image: i.image_url || undefined, offers: i.price != null ? { "@type": "Offer", price: i.price, priceCurrency: v.country === "US" ? "USD" : v.country === "MX" ? "MXN" : "CAD" } : undefined })) })) } : undefined,
  };

  const css = cssFor(T);
  // Sites v4: the owner's own sections (Biz → Website → Design → Sections) — "Private events", "Our story", "Catering"…
  let blocks = Array.isArray(c.blocks) ? c.blocks : [];
  blocks = blocks.filter((b) => b && (b.title || b.body)).slice(0, 8);
  const blocksHtml = blocks.map((b, i) => `<section id="${esc(b.id || "s" + i)}"><div class="wrap"><div class="block ${b.image_url ? (i % 2 ? "right" : "") : "noimg"}">${b.image_url ? `<div class="im" style="background-image:url('${cssu(b.image_url)}')"></div>` : ""}<div>${b.eyebrow ? `<span class="eyebrow">${esc(b.eyebrow)}</span>` : ""}<h2>${esc(b.title || "")}</h2>${b.body ? `<p>${esc(b.body)}</p>` : ""}${b.cta_url && b.cta_label ? `<div style="margin-top:22px"><a class="btn p" href="${href(b.cta_url)}">${esc(b.cta_label)}</a></div>` : ""}</div></div></div></section>`).join("");
  const announce = String(c.announce || "").trim().slice(0, 140);

  const offers = Array.isArray(d.offers) ? d.offers : [];
  const base = (canonical || "").replace(/\/$/, "");
  const menuAll = d.menu || [], dayFmt = (x) => new Date(x).toLocaleDateString("en-CA", { timeZone: v.timezone || "America/Toronto", month: "short", day: "numeric" });
  const offersHtml = offers.length ? `<section id="offers"><div class="wrap"><span class="eyebrow">Right now</span><h2>Offers</h2>${dealGrid(offers.length)}${offers.map((p, k) => {
    const title = p.headline || p.title, big = dealBig(p.offer, title);
    return dealCard({ photo: p.image_url || dealPhoto(`${p.title} ${p.headline || ""}`, menuAll), big: big || p.offer || "Offer", title, chips: [p.offer && [p.offer, true], p.ends_at && [`Ends ${dayFmt(p.ends_at)}`]].filter(Boolean),
      text: p.code ? "Open it for your code." : "", url: `${base}/p/${p.slug}`, label: "See the offer", name: `See the offer: ${title}`, lead: k === 0 && offers.length % 2 === 1 });
  }).join("")}</div></div></section>` : "";
  const today = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(new Intl.DateTimeFormat("en-US", { timeZone: v.timezone || "America/Toronto", weekday: "short" }).format(new Date()));
  const isToday = (sp) => { const n = specialDays(sp.days); return n === "Every day" || n.split(" · ").includes(NUM_DAY[today]) || (n === "Weekdays" && today > 0 && today < 6) || (n === "Weekends" && (today === 0 || today === 6)); };
  const specials = (d.specials || []).map((sp, i) => [sp, isToday(sp) ? 0 : 1, i]).sort((x, y) => x[1] - y[1] || x[2] - y[2]).map((x) => x[0]); // what's on today comes first
  const specialsHtml = on.specials && specials.length ? `<section id="specials"><div class="wrap"><span class="eyebrow">This week</span><h2>Specials</h2>${dealGrid(specials.length)}${specials.map((sp, k) => {
    const m = String(sp.title || "").match(/^(.{2,}?)[\s:–-]+(\$\d+(?:\.\d\d)?)$/), title = m ? m[1] : sp.title, price = m ? m[2] : "", days = specialDays(sp.days), photo = dealPhoto(title, menuAll);
    return dealCard({ photo, big: price || dealBig(sp.title, sp.description) || days, title, price: photo ? price : "", text: sp.description, lead: k === 0 && specials.length % 2 === 1, soft: true,
      chips: [[days, true], isToday(sp) && days !== "Every day" && ["On today"], sp.time_start && [`${h12(sp.time_start)}${sp.time_end ? "–" + h12(sp.time_end) : ""}`]].filter(Boolean), url: on.menu && menuAll.length ? "#menu" : "", label: "See the menu", name: `${title}: see the menu` });
  }).join("")}</div></div></section>` : "";

  // One menu item. A photo that fails to load removes itself, so a dead link never leaves a grey box.
  const zoom = (i) => `data-lb data-img="${esc(i.image_url)}" data-name="${esc(i.name)}" data-price="${esc(money(i.price))}" data-desc="${esc(i.description || "")}" aria-label="See a photo of ${esc(i.name)}"`;
  // Pay with Hearts: only on items the business picked. Tapping the heart shows the ways to pay for it.
  const heartSvg = '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>';
  const num = (n) => Number(n).toLocaleString("en-CA");
  const takesHearts = (i) => !!(i.hearts && (i.hearts.hearts || (i.hearts.mix_hearts && i.hearts.mix_cents)));
  const heart = (i) => takesHearts(i) ? `<button type="button" class="hb" data-hb data-name="${esc(i.name)}" data-price="${esc(money(i.price))}" data-h="${i.hearts.hearts ? esc(num(i.hearts.hearts)) : ""}" data-m="${i.hearts.mix_hearts && i.hearts.mix_cents ? esc(`${num(i.hearts.mix_hearts)} Hearts + ${money(i.hearts.mix_cents / 100)}`) : ""}" aria-label="Pay for ${esc(i.name)} with Hearts">${heartSvg}</button>` : "";
  const anyHearts = d.menu.some((cat) => (cat.items || []).some(takesHearts));
  const row = (i, photo) => `<div class="it${photo ? " ph" : ""}">${photo ? `<button type="button" class="th" ${zoom(i)}><img src="${esc(i.image_url)}" alt="${esc(i.name)}" loading="lazy" onerror="var r=this.closest('.it');this.parentNode.remove();r.classList.remove('ph')"></button>` : ""}<b>${esc(i.name)} ${heart(i)}</b><em>${money(i.price)}</em>${i.description ? `<p>${esc(i.description)}</p>` : ""}</div>`;
  const card = (i) => `<div class="mcw"><button type="button" class="mc" ${zoom(i)}><img src="${esc(i.image_url)}" alt="${esc(i.name)}" loading="lazy" onerror="this.parentNode.style.alignSelf='start';this.remove()"><span><b>${esc(i.name)}</b><em>${money(i.price)}</em>${i.description ? `<small>${esc(i.description)}</small>` : ""}</span></button>${heart(i)}</div>`;
  const menuPhotos = T.menuStyle !== "list" && d.menu.some((cat) => (cat.items || []).some((i) => i.image_url));
  const menuBody = T.menuStyle === "cards" && menuPhotos
    ? `<div class="mcards">${d.menu.map((cat) => { const all = cat.items || [], pics = all.filter((i) => i.image_url), rest = all.filter((i) => !i.image_url); const few = pics.length > 0 && pics.length < 3 && rest.length > 0; return `<div class="cat"><h3>${esc(cat.name)}</h3><div${few ? ` class="mix" style="--pw:${pics.length * 252}px"` : ""}>${pics.length ? `<div class="mgrid">${pics.map(card).join("")}</div>` : ""}${rest.length ? `<div class="mrest">${rest.map((i) => row(i, false)).join("")}</div>` : ""}</div></div>`; }).join("")}</div>`
    : `<div class="menu">${d.menu.map((cat) => { const [first, ...more] = (cat.items || []).map((i) => row(i, menuPhotos && !!i.image_url)); return `<div class="cat${more.length < 8 ? " whole" : ""}"><div class="keep"><h3>${esc(cat.name)}</h3>${first || ""}</div>${more.join("")}</div>`; }).join("")}</div>`;
  const lightbox = menuPhotos ? `<dialog class="lb" id="lb" aria-label="Menu photo"><button type="button" aria-label="Close">×</button><img alt=""><div><b></b><em></em><p></p></div></dialog><script>(function(){var d=document.getElementById("lb");if(!d||!d.showModal)return;document.addEventListener("click",function(e){var b=e.target.closest&&e.target.closest("[data-lb]");if(b){var s=b.dataset,i=d.querySelector("img");i.src=s.img;i.alt=s.name;d.querySelector("b").textContent=s.name;d.querySelector("em").textContent=s.price;d.querySelector("p").textContent=s.desc;d.showModal();return}if(d.open&&(e.target===d||e.target.closest(".lb button")))d.close()})})()</script>` : "";
  const heartSheet = anyHearts ? `<dialog class="lb hs" id="hs" aria-labelledby="hsn"><button type="button" aria-label="Close">×</button><div><h3 id="hsn"></h3><ul><li><span></span><i>regular price</i></li><li>${heartSvg}<span></span><i>all Hearts</i></li><li>${heartSvg}<span></span><i>Hearts and cash</i></li></ul><p>Tell your server you'd like to use Hearts. Extras are added to your bill, and so is tax on any part you pay in cash.</p>${on.join ? `<p>Hearts are for members. <a href="#join" onclick="this.closest('dialog').close()">Join rewards</a></p>` : ""}</div></dialog><script>(function(){var d=document.getElementById("hs");if(!d||!d.showModal)return;var L=d.querySelectorAll("li"),set=function(n,t){L[n].style.display=t?"":"none";L[n].querySelector("span").textContent=t||""};document.addEventListener("click",function(e){var b=e.target.closest&&e.target.closest("[data-hb]");if(b){var s=b.dataset;d.querySelector("h3").textContent=s.name;set(0,s.price);set(1,s.h?s.h+" Hearts":"");set(2,s.m);d.showModal();return}if(d.open&&(e.target===d||e.target.closest("#hs>button")))d.close()})})()</script>` : "";
  const menuHtml = on.menu && d.menu.length ? `<section id="menu"><div class="wrap"><span class="eyebrow">Menu</span><h2>${esc(c.menu_title || "What we're serving")}</h2><p class="sub">${esc(c.menu_sub || "Prices before tax. Ask us about allergies — we're happy to help.")}</p>
${anyHearts ? `<p class="hnote">${heartSvg} Members can pay for these with Hearts. Tap the heart to see how.</p>` : ""}${featured.length ? `<div class="featured">${featured.map((i) => `<div class="fi"><img src="${esc(i.image_url)}" alt="${esc(i.name)}" loading="lazy"><div><span style="color:inherit">${esc(i.name)}</span><span>${money(i.price)}</span></div></div>`).join("")}</div>` : ""}
${menuBody}
${menuPhotos && d.menu.some((cat) => (cat.items || []).some((i) => /\/assets\/drinks\//.test(i.image_url || ""))) ? `<p style="color:var(--muted);font-size:13px;margin-top:18px">Some drink photos are samples. Yours may look different.</p>` : ""}
${d.links.order && on.order ? `<div style="margin-top:34px"><a class="btn p" href="${esc(d.links.order)}">Order for pickup</a></div>` : ""}</div></section>` : "";

  const eventsHtml = on.events && d.events.length ? `<section id="events"><div class="wrap"><span class="eyebrow">Coming up</span><h2>Events</h2><div class="events">${d.events.map((e) => { const dt = e.starts_at ? new Date(e.starts_at) : null; const when = dt ? dt.toLocaleString("en-CA", { timeZone: v.timezone || "America/Toronto", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : ""; return `<div class="ev">${e.image_url ? `<img src="${esc(e.image_url)}" alt="" loading="lazy">` : ""}<div><small>${esc(when)}</small><b>${esc(e.title)}</b>${e.description ? `<p>${esc(String(e.description).slice(0, 140))}</p>` : ""}${e.ticket_url ? `<p style="margin-top:10px"><a class="btn g" style="padding:9px 14px;font-size:14px" href="${href(e.ticket_url)}">Tickets</a></p>` : ""}</div></div>`; }).join("")}</div></div></section>` : "";

  const galleryHtml = on.gallery && d.gallery.length ? `<section id="gallery"><div class="wrap"><span class="eyebrow">Inside</span><h2>Photos</h2><div class="gallery" style="margin-top:28px">${d.gallery.slice(0, 7).map((g) => `<img src="${esc(g.url)}" alt="${esc(g.caption || name)}" loading="lazy">`).join("")}</div></div></section>` : "";

  const reviewsHtml = on.reviews && !(d.feed && d.feed.reviews) && (d.reviews.length || (v.rating && v.review_count)) ? `<section id="reviews"><div class="wrap"><span class="eyebrow">What people say</span><h2>Reviews</h2>
${v.rating && v.review_count ? `<div class="rating"><b>${Number(v.rating).toFixed(1)}</b><div><div class="st">${stars(v.rating)}</div><small>${Number(v.review_count).toLocaleString("en-CA")} review${Number(v.review_count) === 1 ? "" : "s"}</small></div></div>` : ""}
${d.reviews.length ? `<div class="reviews">${d.reviews.map((r) => `<div class="rv"><div class="st">${stars(r.rating)}</div><p>“${esc(r.content)}”</p><small>${esc(r.name)}</small>${r.reply ? `<div class="rr"><b>${esc(name)}: </b>${esc(r.reply)}</div>` : ""}</div>`).join("")}</div>${Number(v.review_count) > d.reviews.length ? `<p style="margin-top:14px;font-size:14.5px;color:var(--muted)">The newest ones, good and bad. The average counts all of them.</p>` : ""}` : ""}</div></section>` : "";

  const rows = hoursRows(v.hours);
  const todayKey = (() => { try { return new Intl.DateTimeFormat("en-CA", { timeZone: v.timezone || "America/Toronto", weekday: "long" }).format(new Date()).toLowerCase(); } catch { return ""; } })();
  const visitHtml = on.hours ? `<section id="visit"><div class="wrap"><span class="eyebrow">Visit</span><h2>Hours & location</h2><div class="visit" style="margin-top:28px">
<div>${rows.length ? `<div class="hours">${rows.map((r) => `<div class="${r.key === todayKey ? "today" : ""}">${r.day}<span>${esc(r.text)}</span></div>`).join("")}</div>` : `<p class="sub">Call us for today's hours.</p>`}
<div class="info" style="margin-top:22px">${place ? `<p>${esc(place)}${v.postal_code ? " " + esc(v.postal_code) : ""}</p>` : ""}${v.phone ? `<p><a href="tel:${esc(tel)}">${esc(v.phone)}</a></p>` : ""}</div>${socialIcons(socialList(c, v), name, c.social_style)}</div>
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
${favicon(v, name, accent)}
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
${fontLink(T)}
<script type="application/ld+json">${JSON.stringify(ld)}</script>
${faq.length ? `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) })}</script>` : ""}
<style>${css}</style>
</head>
<body class="${bar.length ? "hasbar" : ""} l-${layout}">
${announce ? `<div class="ann">${esc(announce)}</div>` : ""}${on.bartv === true ? (() => { const t = tvState(d.tv, v.timezone); return `<a class="tvt" id="tvt" href="#bartv"${t.big ? "" : " hidden"}><i></i><b>${esc(t.tag + (t.title ? ": " + t.title : ""))}</b></a>`; })() : ""}
<nav class="nav"><div class="wrap">${brandLink(v, name, "#top")}<div class="links${nav.length > 8 ? " many" : ""}">${nav.map(([h, t]) => `<a href="${h}">${t}</a>`).join("")}</div><div class="right">${ctas[0] || ""}<button class="tg" type="button" aria-label="Switch light and dark mode" onclick="(function(){var h=document.documentElement,m=h.getAttribute('data-mode')==='dark'?'light':'dark';h.setAttribute('data-mode',m);try{localStorage.setItem('bc-mode',m)}catch(e){}})()"><svg class="sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg><svg class="moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg></button></div></div></nav>
${(() => {
  const eyebrow = [v.category, v.city].filter(Boolean).length ? `<span class="eyebrow">${esc([v.category, v.city].filter(Boolean).join(" · "))}</span><br>` : "";
  const openPill = o ? `<span class="open ${o.isOpen ? "" : "closed"}"><i></i>${o.isOpen ? `Open now · until ${esc(o.close)}` : `Closed now · opens ${esc(o.open)}`}</span>` : "";
  const h1 = `<h1>${esc(c.headline || name)}</h1>`;
  const lead = tagline ? `<p>${esc(tagline)}</p>` : about ? `<p>${esc(about.slice(0, 180))}</p>` : "";
  const ctaRow = `<div class="ctas">${ctas.slice(0, 2).join("")}</div>`;
  const factsRow = facts.length ? `<div class="facts">${facts.map((f) => f === place ? `<a href="https://www.google.com/maps/search/?api=1&query=${mapsQ}" target="_blank" rel="noopener">${ICON.pin}${esc(f)}</a>` : f === v.phone ? `<a href="tel:${esc(tel)}">${ICON.phone}${esc(f)}</a>` : `<span>${ICON.clock}${esc(f)}</span>`).join("")}</div>` : "";
  const photos = [hero, ...d.gallery.map((g) => g.url)].filter((u, i, a) => u && a.indexOf(u) === i);
  const bgDiv = `<div class="bg" style="${hero ? `background-image:url('${cssu(hero)}')` : "background:linear-gradient(135deg,#1a1a1a,#0c0c0c)"}"></div>`;
  if (layout === "classic" || layout === "bold") return `<header class="hero photo" id="top">${bgDiv}<div class="wrap"><div>${eyebrow}${openPill}${h1}${lead}${ctaRow}${factsRow}</div></div></header>`;
  if (layout === "editorial") return `<header class="hero" id="top"><div class="wrap"><div>${eyebrow}${openPill}${h1}${lead}${ctaRow}${factsRow}</div><div class="img" style="${hero ? `background-image:url('${cssu(hero)}')` : ""}"></div></div></header>`;
  if (layout === "minimal") return `<header class="hero" id="top"><div class="wrap">${v.logo_url ? `<img class="logo" src="${esc(v.logo_url)}" alt="">` : ""}${eyebrow}${openPill}${h1}${lead}${ctaRow}${factsRow}</div>${photos.length ? `<div class="strip">${photos.slice(0, 3).map((u) => `<div style="background-image:url('${cssu(u)}')"></div>`).join("")}</div>` : ""}</header>`;
  return `<header class="hero" id="top"><div class="wrap"><div class="top"><div>${eyebrow}${h1}${lead}${ctaRow}</div><div class="side">${openPill}${factsRow}</div></div>${photos.length ? `<div class="mosaic">${photos.slice(0, 5).map((u) => `<div style="background-image:url('${cssu(u)}')"></div>`).join("")}</div>` : ""}</div></header>`;
})()}
${(() => {
  const aboutHtml = about && tagline ? `<section id="about"><div class="wrap duo"><div><span class="eyebrow">About</span><h2>${esc(c.about_title || `Welcome to ${name}`)}</h2></div><p class="big">${esc(about)}</p></div></section>` : "";
  const faqHtml = faq.length ? `<section id="faq"><div class="wrap duo"><div><span class="eyebrow">Good to know</span><h2>Questions people ask</h2>${v.phone ? `<p class="sub">Something else? Call us at <a href="tel:${esc(tel)}" style="color:var(--text);font-weight:600;white-space:nowrap">${esc(v.phone)}</a>.</p>` : ""}</div><div class="faq">${faq.map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join("")}</div></div></section>` : "";
  const parts = { offers: offersHtml, bartv: on.bartv === true ? tvSection(d.tv, v, { slug: s.slug, custom_domain: s.custom_domain }, hero, preview) : "", book: booking ? bookSection(booking, v, { url: SUPABASE_URL, anon: ANON, api: BOOK_API, slug: s.slug, host: s.custom_domain || null, token: d.token || null, preview, tel }) : "", specials: specialsHtml, about: aboutHtml, blocks: blocksHtml, menu: menuHtml, events: eventsHtml, gallery: galleryHtml, feed: d.feed ? feedSection(d.feed, v, { slug: s.slug, custom_domain: s.custom_domain, designing: preview }) : "", reviews: reviewsHtml, join: on.join ? joinSection(d.join, v, { slug: s.slug, custom_domain: s.custom_domain }, preview) : "", faq: faqHtml, visit: visitHtml };
  let i = 0;
  return T.order.map((k) => parts[k] || "").filter(Boolean).join("\n").replace(/<section id="/g, () => `<section${i++ % 2 ? ' class="alt"' : ""} id="`);
})()}
<footer><div class="wrap"><div>© ${new Date().getFullYear()} ${esc(name)}${v.city ? " · " + esc(v.city) : ""}</div>${on.hours ? "" : socialIcons(socialList(c, v), name, c.social_style)}${on.join ? `<a href="#join" style="color:var(--ink);font-weight:700">Join our rewards</a>` : ""}<a class="pw" href="https://barchata.com" rel="noopener"><img src="https://barchata.com/assets/barchata-icon.png" alt="">Powered by <b>BarChata</b></a>${v.city ? `<a href="https://www.barchata.com/sites/${esc(String(v.city).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""))}" rel="noopener">More places in ${esc(v.city)}</a>` : ""}</div></footer>
${on.menu ? lightbox + heartSheet : ""}
${bar.length ? `<div class="bar">${bar.slice(0, booking ? 3 : 4).join("")}</div>` : ""}
${preview && !designing ? '<div class="preview">Preview — not published yet</div>' : ""}
${preview ? "" : `<script>(function(){try{if(/bot|crawl|spider|slurp|preview|lighthouse/i.test(navigator.userAgent))return;var b=JSON.stringify(${JSON.stringify(d.site.custom_domain ? { p_host: d.site.custom_domain } : { p_slug: s.slug })});fetch("${SUPABASE_URL}/rest/v1/rpc/site_hit",{method:"POST",keepalive:true,headers:{"Content-Type":"application/json","apikey":"${ANON}","Authorization":"Bearer ${ANON}"},body:b}).catch(function(){})}catch(e){}})()</script>`}
</body></html>`;
}

// Sites v3 (Dec 28, 2026): a landing page for one offer — barchata.com/site/<venue>/p/<page>. Same look as the site,
// one message, one button. Built in Biz → Website → Landing pages.
function renderPage(d, { canonical, preview, siteUrl }) {
  const v = d.venue, s = d.site, pg = d.page, c = s.content || {};
  const T = tokens(s, v);
  const { accent, mode } = T;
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
  const css = cssFor(T) + `
.lp{min-height:calc(100vh - 64px);display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:center;gap:56px;padding:56px 22px;max-width:1080px;margin:0 auto}
.lp .img{aspect-ratio:4/5;border-radius:var(--r);background:var(--bg3) center/cover no-repeat;box-shadow:0 30px 80px var(--shadow)}
.lp h1{font-size:clamp(36px,5.2vw,62px);line-height:1.04;letter-spacing:-.025em;margin:12px 0 14px}
.lp .offer{display:inline-block;background:var(--accent);color:var(--onaccent);font-weight:800;font-size:clamp(18px,2.4vw,24px);padding:10px 18px;border-radius:var(--rs);letter-spacing:-.01em}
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
${favicon(v, name, accent)}
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
${fontLink(T)}
<script type="application/ld+json">${JSON.stringify(ld)}</script>
<script>(function(){try{var s=localStorage.getItem("bc-mode"),m=s==="dark"||s==="light"?s:"${mode}";document.documentElement.setAttribute("data-mode",m)}catch(e){}})()</script>
<style>${css}</style>
</head>
<body>
<nav class="nav"><div class="wrap">${brandLink(v, name, esc(siteUrl))}<div class="links"><a href="${esc(siteUrl)}#menu">Menu</a><a href="${esc(siteUrl)}#visit">Visit</a></div><div class="right">${ctaHref ? `<a class="btn p" href="${href(ctaHref)}">${esc(ctaLabel)}</a>` : ""}<button class="tg" type="button" aria-label="Switch light and dark mode" onclick="(function(){var h=document.documentElement,m=h.getAttribute('data-mode')==='dark'?'light':'dark';h.setAttribute('data-mode',m);try{localStorage.setItem('bc-mode',m)}catch(e){}})()"><svg class="sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg><svg class="moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg></button></div></div></nav>
<main class="lp">
  <div>
    ${d.expired ? `<div class="gone">This offer ended${endsText ? ` on ${esc(endsText)}` : ""}. Here's what's on now:</div>` : d.not_yet ? `<div class="gone">Starts soon — check back${pg.starts_at ? ` on ${esc(new Date(pg.starts_at).toLocaleDateString("en-CA", { timeZone: v.timezone || "America/Toronto", weekday: "long", month: "long", day: "numeric" }))}` : ""}.</div>` : ""}
    ${pg.offer ? `<span class="offer">${esc(pg.offer)}</span>` : `<span class="eyebrow">${esc(name)}</span>`}
    <h1>${esc(pg.headline || pg.title)}</h1>
    ${pg.body ? `<p class="body">${esc(pg.body)}</p>` : ""}
    ${pg.code && !d.expired ? `<div class="code"><span>Show this code</span><b>${esc(pg.code)}</b></div>` : ""}
    <div class="cta">${ctaHref && !d.expired ? `<a class="btn p" href="${href(ctaHref)}" onclick="try{navigator.sendBeacon&&fetch('${esc(d.clickUrl || "")}',{method:'POST',keepalive:true,headers:{'Content-Type':'application/json','apikey':'${esc(d.apikey || "")}'},body:'{\"p_id\":\"${esc(pg.id)}\"}'})}catch(e){}">${esc(ctaLabel)}</a>` : ""}<a class="btn g" href="${esc(siteUrl)}">See the full site</a></div>
    <div class="meta">${o ? `<span>${o.isOpen ? `Open now · until ${esc(o.close)}` : `Closed now · opens ${esc(o.open)}`}</span>` : ""}${place ? `<span>${esc(place)}</span>` : ""}${v.phone ? `<span>${esc(v.phone)}</span>` : ""}${ends && !d.expired ? `<span>Ends ${esc(endsText)}</span>` : ""}</div>
  </div>
  <div class="img" style="${hero ? `background-image:url('${cssu(hero)}')` : ""}"></div>
</main>
<footer><div class="wrap"><div>© ${new Date().getFullYear()} ${esc(name)}${v.city ? " · " + esc(v.city) : ""}</div>${socialIcons(socialList(c, v), name, c.social_style)}<a class="pw" href="https://barchata.com" rel="noopener"><img src="https://barchata.com/assets/barchata-icon.png" alt="">Powered by <b>BarChata</b></a></div></footer>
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

    const readFeed = async () => {
      const fr = await fetch(`${SUPABASE_URL}/rest/v1/rpc/site_feed_public`, { method: "POST", headers: { "Content-Type": "application/json", apikey: ANON, Authorization: `Bearer ${ANON}` }, body: JSON.stringify({ p_slug: slug, p_host: slug ? null : host, p_preview: preview }) });
      if (!fr.ok) throw new Error(`site_feed_public ${fr.status}`);
      const f = await fr.json();
      return f && Array.isArray(f.items) ? f : null;
    };
    // The page asks for this every 25 seconds while someone is looking. Shared at the edge for 10 seconds, so 1 visitor or 1,000 cost the same.
    if (url.searchParams.get("feed")) {
      let f;
      try { f = await readFeed(); } catch (e) { console.error(e); res.statusCode = 502; res.setHeader("Cache-Control", "no-store"); return res.end("{}"); }
      const vn = f && f.venue_name ? f.venue_name : "us";
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Cache-Control", preview ? "no-store" : "public, s-maxage=10, stale-while-revalidate=20");
      return res.end(JSON.stringify(f ? { items: f.items.map((i) => ({ k: feedKey(i), h: feedCard(i, vn) })) } : { off: true, items: [] }));
    }
    const readTv = async () => {
      const tr = await fetch(`${SUPABASE_URL}/rest/v1/rpc/site_tv_public`, { method: "POST", headers: { "Content-Type": "application/json", apikey: ANON, Authorization: `Bearer ${ANON}` }, body: JSON.stringify({ p_slug: slug, p_host: slug ? null : host, p_preview: preview }) });
      if (!tr.ok) throw new Error(`site_tv_public ${tr.status}`);
      const t = await tr.json();
      return t && t.venue_id ? t : null;
    };
    if (url.searchParams.get("tv")) {
      let t;
      try { t = await readTv(); } catch (e) { console.error(e); res.statusCode = 502; res.setHeader("Cache-Control", "no-store"); return res.end("{}"); }
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Cache-Control", "public, s-maxage=10, stale-while-revalidate=20");
      return res.end(JSON.stringify(tvState(t, t && t.timezone)));
    }
    const tvP = page ? null : readTv().catch((e) => { console.error(e); return null; });
    const joinP = page ? null : fetch(`${SUPABASE_URL}/rest/v1/rpc/site_join_public`, { method: "POST", headers: { "Content-Type": "application/json", apikey: ANON, Authorization: `Bearer ${ANON}` }, body: JSON.stringify({ p_slug: slug, p_host: slug ? null : host, p_preview: preview }) }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
    const bookP = page ? null : fetch(`${SUPABASE_URL}/rest/v1/rpc/site_book_public`, { method: "POST", headers: { "Content-Type": "application/json", apikey: ANON, Authorization: `Bearer ${ANON}` }, body: JSON.stringify({ p_slug: slug, p_host: slug ? null : host, p_preview: preview }) }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
    const feedP = page ? null : readFeed().catch((e) => { console.error(e); return null; });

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
    data.feed = feedP ? await feedP : null;
    data.tv = tvP ? await tvP : null;
    data.join = joinP ? await joinP : null;
    data.book = bookP ? await bookP : null; data.token = preview; // null when booking is off, or the calendar isn't set up
    if (!data.join) data.site.sections = Object.assign({}, data.site.sections, { join: false }); // sign-up not available: no form that would only refuse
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
    // Sites v4 design studio: while the owner designs in Biz, the preview iframe passes the unsaved theme/content as ?t=
    // (JSON). Only honoured together with ?preview=, never cached, never indexed. Nothing is written.
    let designing = false;
    const tRaw = url.searchParams.get("t");
    if (preview && tRaw && tRaw.length < 16000) {
      try {
        const t = JSON.parse(tRaw);
        if (t && typeof t === "object") {
          if (t.theme && typeof t.theme === "object") data.site.theme = Object.assign({}, data.site.theme || {}, t.theme);
          if (t.content && typeof t.content === "object") data.site.content = Object.assign({}, data.site.content || {}, t.content);
          if (t.sections && typeof t.sections === "object") data.site.sections = Object.assign({}, data.site.sections || {}, t.sections);
          if (typeof t.template === "string") data.site.template = t.template;
          designing = true;
        }
      } catch { /* ignore a bad t */ }
    }
    let html = render(data, { canonical, preview: (!!preview && data.site.status !== "published") || designing, designing });
    // Tells the Biz design panel the page has really drawn, so it never swaps in a blank frame. Carries no data.
    if (preview) html = html.replace("</body></html>", `<script>try{if(parent!==window)parent.postMessage({bc:"site-ready"},"*")}catch(e){}</script></body></html>`);
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", preview ? "no-store" : "public, s-maxage=60, stale-while-revalidate=600");
    // The Biz design panel shows the site in an iframe.
    res.setHeader("Content-Security-Policy", "frame-ancestors 'self' https://biz.barchata.com http://localhost:5173");
    if (designing) res.setHeader("X-Robots-Tag", "noindex");
    res.end(html);
  } catch (e) {
    console.error("site render failed", e);
    res.statusCode = 500; res.end("Something went wrong rendering this site.");
  }
};
module.exports.render = render;
module.exports.renderPage = renderPage;
module.exports.PRESETS = PRESETS;
module.exports.FONTS = FONTS;
module.exports.PALETTES = PALETTES;
