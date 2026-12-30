// barchata.com/book/<name>: a business's own booking page, no website needed (Dec 29, 2026).
// One question on each screen: what and who, when, your name. Same functions as the booking section on BarChata Sites (_book.js), so
// both show the same open times and the database refuses a double booking either way. The business switches it on in Biz → Bookings.
const fs = require("fs");
const path = require("path");
const URL_ = process.env.BC_SUPABASE_URL || "https://gsnxtstesvysesgbxnwr.supabase.co";
const API = process.env.BC_BOOK_API || "https://biz.barchata.com/api/bookings/site";
let ANON = process.env.SUPABASE_ANON_KEY || "";
if (!ANON) try { ANON = (fs.readFileSync(path.join(__dirname, "..", "app", "config.js"), "utf8").match(/anonKey:\s*'([^']+)'/) || [])[1] || ""; } catch { /* answered below */ }

const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const js = (x) => JSON.stringify(x).replace(/</g, "\\u003c").replace(/\u2028|\u2029/g, " ");
const light = (h) => { const n = parseInt(h.slice(1), 16), l = [n >> 16 & 255, n >> 8 & 255, n & 255].map((c) => { c /= 255; return c <= .03928 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4); }); return .2126 * l[0] + .7152 * l[1] + .0722 * l[2]; };

const CSS = (accent) => `
:root{--bg:#F5F3EF;--card:#fff;--line:#DDD8CE;--ink:#16150F;--mute:#645F55;--red:#B42318;--a:${accent};--on:${light(accent) > .183 ? "#16150F" : "#fff"};color-scheme:light}
[data-mode=dark]{--bg:#0E0E0E;--card:#171717;--line:#303030;--ink:#F7F5F1;--mute:#A8A399;--red:#F87171;color-scheme:dark}
*{box-sizing:border-box;margin:0}body{font:16px/1.4 'DM Sans',system-ui,sans-serif;background:var(--bg);color:var(--ink);-webkit-font-smoothing:antialiased}[hidden]{display:none!important}
button,input,textarea{font:inherit;color:inherit}button{cursor:pointer;background:none;border:0}a{color:inherit}:focus-visible{outline:3px solid var(--ink);outline-offset:2px}
.p{max-width:520px;min-height:100vh;min-height:100dvh;margin:0 auto;display:flex;flex-direction:column}
.top{display:flex;align-items:center;gap:12px;padding:18px 20px 14px}.top>img,.top>i{flex:none;width:46px;height:46px;border-radius:12px;object-fit:cover;background:var(--card)}.top>i{display:grid;place-items:center;background:var(--a);color:var(--on);font-style:normal;font-weight:800;font-size:20px}.top>div{flex:1;min-width:0}.top b{display:block;font-size:17px;line-height:1.25;overflow-wrap:anywhere}.top small{font-size:14px;color:var(--mute)}
.top button{flex:none;width:44px;height:44px;border-radius:50%;border:1px solid var(--line);background:var(--card);display:grid;place-items:center}
main{flex:1;padding:6px 20px 24px;display:flex;flex-direction:column;gap:16px}main:focus{outline:0}h1{font-size:30px;line-height:1.1;font-weight:800;letter-spacing:-.02em;text-wrap:balance}h2{font-size:17px;line-height:1.3;margin-top:6px}.m{color:var(--mute)}
.svc{border-top:1px solid var(--line)}.svc button{width:100%;display:flex;align-items:center;gap:14px;min-height:66px;padding:10px 2px;border-bottom:1px solid var(--line);text-align:left}.svc i{flex:none;width:22px;height:22px;border-radius:50%;border:2px solid var(--mute)}.svc [aria-checked=true] i{border:7px solid var(--ink)}.svc.many i{border-radius:7px}.svc.many [aria-checked=true] i{border:2px solid var(--ink);background:var(--ink) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23fff' stroke-width='4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M19 7L10 17l-5-5'/%3E%3C/svg%3E") center/16px no-repeat}[data-mode=dark] .svc.many [aria-checked=true] i{background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M19 7L10 17l-5-5'/%3E%3C/svg%3E")}.svc span{flex:1;min-width:0;overflow-wrap:anywhere;font-weight:600;font-size:17px}.svc small{display:block;font-size:14.5px;font-weight:400;color:var(--mute)}.svc em{font-style:normal;font-weight:700;font-size:17px}
.pick{display:flex;flex-wrap:wrap;gap:8px}.pick button,.days button,.times button{border-radius:999px;border:1px solid var(--line);background:var(--card);font-weight:600;min-height:46px;padding:0 18px}.pick.n button{min-width:54px;padding:0 10px}[aria-checked=true],[aria-pressed=true]{border-color:var(--ink)}.pick [aria-checked=true],.days [aria-pressed=true],.times [aria-pressed=true]{background:var(--ink);color:var(--bg);border-color:var(--ink)}
.mon{display:flex;align-items:center;gap:8px}.mon b{flex:1;font-size:17px}.mon button{width:44px;height:44px;border-radius:50%;border:1px solid var(--line);background:var(--card);font-size:22px;line-height:1}.mon button:disabled{opacity:.35;cursor:default}
.days{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px}.days button{min-height:68px;padding:0;border-radius:14px;border-color:transparent;background:none}.days small{display:block;font-size:13px;font-weight:400}.days b{font-size:19px}.days button:disabled{opacity:.38;cursor:default}.days button:disabled b{font-weight:400}.days button:not(:disabled):not([aria-pressed=true]){background:var(--card);border-color:var(--line)}
.times{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.times button{min-height:50px;border-radius:12px;padding:0}
label{display:grid;gap:6px;font-weight:600;font-size:15px}input,textarea{width:100%;min-height:52px;padding:12px 14px;border-radius:12px;border:1px solid var(--mute);background:var(--card);font-size:17px;font-weight:400}textarea{min-height:80px;resize:vertical}.hp{position:absolute;left:-9999px}.err{color:var(--red);font-weight:600}.err:empty{display:none}.fine{font-size:14.5px;color:var(--mute)}
.bar{position:sticky;bottom:0;display:flex;gap:10px;padding:14px 20px calc(14px + env(safe-area-inset-bottom));background:var(--card);border-top:1px solid var(--line)}.b{min-height:54px;padding:0 18px;border-radius:14px;border:1px solid var(--line);background:var(--card);font-weight:600;display:grid;place-items:center;text-align:center;text-decoration:none}.b.go{flex:1;background:var(--a);color:var(--on);border-color:transparent;font-weight:700;font-size:17px}.b.ink{background:var(--ink);color:var(--bg);border-color:var(--ink);font-weight:700}.b:disabled{opacity:.5;cursor:default}
.by{padding:12px 0 16px;text-align:center;font-size:13px;color:var(--mute)}.by a{display:inline-flex;align-items:center;gap:7px;min-height:24px;text-decoration:none}.by img{width:16px;height:16px;object-fit:contain}
.ok{width:68px;height:68px;border-radius:50%;background:var(--a);color:var(--on);display:grid;place-items:center}.end{margin:auto 0;display:grid;gap:16px}.end h1{font-size:38px;letter-spacing:-.03em;overflow-wrap:anywhere}.end .w{font-size:19px;font-weight:600}
/* photos and reviews (Dec 30, 2026) */
.rate{padding:0;display:inline-flex;align-items:center;gap:8px;min-height:44px;font-weight:600;text-align:left;width:fit-content}.rate b{font-weight:800}.rate u{text-underline-offset:3px;color:var(--mute);font-weight:400}.st{display:inline-flex;gap:1px;color:#B45309}[data-mode=dark] .st{color:#FBBF24}.st svg{width:17px;height:17px}.st .no{color:var(--line)}
.shots{display:flex;gap:8px;overflow-x:auto;margin:0 -20px;padding:2px 20px 6px;scroll-snap-type:x proximity;scrollbar-width:none}.shots::-webkit-scrollbar{display:none}.shots button{padding:0;flex:none;width:132px;height:164px;border-radius:16px;overflow:hidden;background:var(--card);scroll-snap-align:start;scroll-margin-left:20px}.shots img,.big img{display:block;width:100%;height:100%;object-fit:cover}
.big{position:relative;border-radius:20px;overflow:hidden;background:var(--card);height:min(56vh,520px)}.big img{object-fit:contain}.turn{display:flex;align-items:center;justify-content:space-between;gap:10px}.turn button{width:48px;height:48px;border-radius:50%;border:1px solid var(--line);background:var(--card);font-size:24px;line-height:1}
.rv{border-top:1px solid var(--line);padding:16px 0 2px;display:grid;gap:6px}.rv p{overflow-wrap:anywhere}.rv .who{font-size:14.5px;color:var(--mute)}.rv blockquote{margin:4px 0 0;padding:12px 14px;border-radius:14px;background:var(--card);font-size:15px;overflow-wrap:anywhere}.score{display:flex;align-items:center;gap:14px}.score b{font-size:52px;line-height:1;font-weight:800;letter-spacing:-.03em}
@media(min-width:700px){.p{min-height:0;margin:40px auto;border:1px solid var(--line);border-radius:28px;background:var(--bg)}main{min-height:460px}}
@media(max-width:350px){.times{grid-template-columns:1fr 1fr}main,.top,.bar{padding-left:14px;padding-right:14px}}
`;

const shell = ({ title, desc, canonical, body, accent, index, image }) => `<!DOCTYPE html><html lang="en" data-mode="light"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${esc(title)}</title>${desc ? `<meta name="description" content="${esc(desc)}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(canonical)}">${image ? `<meta property="og:image" content="${esc(image)}">` : ""}<meta name="twitter:card" content="${image ? "summary_large_image" : "summary"}"><link rel="canonical" href="${esc(canonical)}">` : ""}${index ? "" : `<meta name="robots" content="noindex">`}<link rel="icon" href="/favicon-32.png"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,400;9..40,600;9..40,700;9..40,800&display=swap" rel="stylesheet"><style>${CSS(accent)}</style><script>try{if(localStorage.getItem("bc_book_mode")==="dark")document.documentElement.dataset.mode="dark"}catch(e){}</script></head><body>${body}</body></html>`;
const by = `<div class="by"><a href="https://barchata.com"><img src="/assets/barchata-icon.png" alt="">Powered by BarChata</a></div>`;

function page(d, slug) {
  const b = d.book, svc = b.services || [], who = b.who || [], accent = /^#[0-9a-f]{6}$/i.test(d.colour || "") ? d.colour : "#16150F";
  const where = [d.address, d.city].filter(Boolean).filter((x, i, a) => !i || !String(a[0]).toLowerCase().includes(String(x).toLowerCase())).join(", ");
  const shots = (d.photos || []).filter((x) => /^https:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/public\//.test(x.url || ""));
  const cfg = { slug: "book/" + slug, name: d.name, where, phone: d.phone || "", t: !!b.tables, max: Math.min(b.seats || 8, 12), s: svc.map((x) => ({ i: x.id, n: x.name, m: x.minutes, p: x.price_cents, g: (x.options || []).map((g) => ({ i: g.id, n: g.name, a: g.min, z: g.max, o: g.o })) })), w: who.map((x) => ({ i: x.id, n: x.name, s: x.item_ids, own: x.own || null })), place: who.length > 0 && who.every((x) => x.kind === "place"), go: !!b.travel && !who.some((x) => x.kind === "person"), d: b.today, l: b.last, now: !!b.now, fill: !!d.fill, policy: b.policy || "",
    ph: shots.map((x) => ({ u: x.url, c: x.caption || "", i: x.item, w: x.who })), rv: d.stars && d.stars.n ? { n: d.stars.n, a: Number(d.stars.avg), l: d.stars.list || [] } : null };
  // black on dark would vanish, so a business with no colour of its own gets the page's ink instead
  const plain = accent === "#16150F" ? "<style>:root{--a:var(--ink);--on:var(--bg)}</style>" : "";
  const logo = /^https:\/\//.test(d.logo || "") ? `<img src="${esc(d.logo)}" alt="">` : `<i aria-hidden="true">${esc((String(d.name || "B").match(/[\p{L}\p{N}]/u) || ["B"])[0].toUpperCase())}</i>`;
  return shell({ title: `Book ${d.name}${d.city ? ` in ${d.city}` : ""}`, desc: `See open times at ${d.name} and book online. No account needed.`, canonical: `https://barchata.com/book/${slug}`, accent, index: !d.demo, image: shots.length ? shots[0].url : "",
    body: `${plain}<div class="p"><header class="top">${logo}<div><b>${esc(d.name)}</b><small>${esc(where)}</small></div><button type="button" id="mode" aria-label="Switch light or dark"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/></svg></button></header>
<main id="m" tabindex="-1"><p class="m">Loading open times…</p><noscript><p>Turn on JavaScript to book${d.phone ? `, or call ${esc(d.phone)}` : ""}.</p></noscript></main><div class="bar" id="bar" hidden></div>${by}</div>
<script>(${client.toString()})(${js(cfg)},${js(URL_)},${js(ANON)},${js(API)})</script>` });
}

/* istanbul ignore next: runs in the visitor's browser */
function client(C, U, K, API) {
  var M = document.getElementById("m"), B = document.getElementById("bar"), root = document.documentElement;
  document.getElementById("mode").onclick = function () { var x = root.dataset.mode === "dark" ? "light" : "dark"; root.dataset.mode = x; try { localStorage.setItem("bc_book_mode", x); } catch (e) { /* private window */ } };
  var el = function (t, x, c) { var n = document.createElement(t); if (x != null) n.textContent = x; if (c) n.className = c; return n; }, put = function (p) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) p.appendChild(arguments[i]); return p; };
  var btn = function (x, c, f) { var b = el("button", x, c); b.type = "button"; b.onclick = f; return b; };
  var utc = function (d) { return new Date(d + "T00:00:00Z"); }, add = function (d, n) { return new Date(utc(d).getTime() + n * 864e5).toISOString().slice(0, 10); }, say = function (d, o) { o.timeZone = "UTC"; return utc(d).toLocaleDateString("en-CA", o); };
  var clock = function (t) { var h = +t.slice(0, 2); return ((h + 11) % 12 + 1) + ":" + t.slice(3) + (h % 24 < 12 ? " AM" : " PM"); }, long = function (m) { return m < 60 ? m + " min" : Math.floor(m / 60) + " h" + (m % 60 ? " " + m % 60 + " min" : ""); }, cash = function (c) { return c ? "$" + (c / 100).toFixed(c % 100 ? 2 : 0) : ""; };
  var full = function (d) { return say(d, { weekday: "long", month: "long", day: "numeric" }); };
  var ask1 = C.t || C.s.length > 1 || C.w.length > 1, start = ask1 ? 1 : C.s.length && C.s[0].g.length ? 7 : 2; // with one service and one person there is nothing to choose
  var st = { step: start, items: C.s.length ? [C.s[0].i] : [], opts: {}, many: false, who: C.w.length === 1 ? C.w[0].i : null, party: Math.min(2, C.max), from: C.d, day: null, time: null }, F = { n: "", c: "", a: "", o: "", w: "" }, got = {}, run = 0, look = 0, state = "wait", all = false, note = "", sending = false, made = null, part = "any", wanted = null, shot = 0;
  var picked = function () { return st.items.map(function (i) { return C.s.filter(function (x) { return x.i === i; })[0]; }).filter(Boolean); }, who = function () { return C.w.filter(function (x) { return x.i === st.who; })[0]; }, does = function (w) { return !w.s || st.items.every(function (i) { return w.s.indexOf(i) >= 0; }); };
  // the option groups for what they picked; the same group on two services shows once
  var groups = function () { var seen = {}, out = []; picked().forEach(function (x) { x.g.forEach(function (g) { if (!seen[g.i]) { seen[g.i] = 1; out.push(g); } }); }); return out; };
  var chosen = function () { var out = []; groups().forEach(function (g) { g.o.forEach(function (o) { if (st.opts[o.id]) out.push(o); }); }); return out; };
  var missing = function () { return groups().filter(function (g) { return g.o.filter(function (o) { return st.opts[o.id]; }).length < g.a; })[0]; };
  // comes with it: picked to begin with
  var fresh = function () { var keep = st.opts; st.opts = {}; groups().forEach(function (g) { var had = g.o.filter(function (o) { return keep[o.id]; }); (had.length ? had : g.o.filter(function (o) { return o.d; })).forEach(function (o) { st.opts[o.id] = true; }); }); };
  var add2 = function (w) { var m = 0, p = 0; picked().forEach(function (x) { var o = w && w.own && w.own[x.i] || {}; m += o.m || x.m; p += o.p != null ? o.p : x.p || 0; }); chosen().forEach(function (o) { m += o.m; p += o.p; }); return { m: m, p: p }; };
  // how long and how much; "from" when it depends on the person
  var total = function () { if (!st.items.length) return ""; var l = (who() ? [who()] : C.w.length ? C.w.filter(does) : [null]).map(add2); if (!l.length) l = [add2(null)]; var m = l.map(function (x) { return x.m; }), p = l.map(function (x) { return x.p; }), lm = Math.min.apply(0, m), lp = Math.min.apply(0, p); return long(lm) + (Math.max.apply(0, m) > lm ? " or more" : "") + (lp || Math.max.apply(0, p) ? ", " + (Math.max.apply(0, p) > lp ? "from " : "") + (cash(lp) || "$0") : ""); };
  var name1 = function () { return C.t ? "Table for " + st.party : picked().map(function (x) { return x.n; }).join(" + ") || "Your booking"; }, full1 = function () { var seen = {}; return C.t ? name1() : picked().map(function (x) { var l = []; x.g.forEach(function (g) { if (seen[g.i]) return; seen[g.i] = 1; g.o.forEach(function (o) { if (st.opts[o.id] && !(o.d && !o.p && !o.m)) l.push(o.n); }); }); return x.n + (l.length ? " (" + l.join(", ") + ")" : ""); }).join(" + ") || "Your booking"; };
  var what = function () { return full1() + (who() ? " with " + who().n : ""); };
  // the phone's back button goes back a question, not off the page
  var step = function (n) { st.step = n; try { history.pushState({ s: n }, ""); } catch (e) { /* fine without */ } draw(true); };
  try { history.replaceState({ s: st.step }, ""); } catch (e) { /* fine without */ }
  window.addEventListener("popstate", function (e) { if (sending) return; if (made) { location.reload(); return; } st.step = (e.state && e.state.s) || start; if (st.step === 3 && !st.time) st.step = 2; draw(true); });
  var changed = function () { got = {}; st.from = C.d; st.day = st.time = null; look = 0; load(); };

  function radios(box, list, on, pick) {
    box.setAttribute("role", "radiogroup"); var bs = [];
    list.forEach(function (x, i) { var b = btn(null, null, function () { pick(x.v); draw(); var a = M.querySelectorAll("[role=radio]"); for (var k = 0; k < a.length; k++) if (a[k].dataset.k === b.dataset.k) a[k].focus({ preventScroll: true }); }); put(b, x.node || document.createTextNode(x.n)); if (x.node) while (x.node.firstChild) b.insertBefore(x.node.firstChild, x.node); if (x.node) x.node.remove(); b.dataset.k = (box.className || "") + i; b.setAttribute("role", "radio"); b.setAttribute("aria-checked", x.v === on); b.tabIndex = x.v === on ? 0 : -1; bs.push(b); box.appendChild(b); });
    if (!bs.some(function (b) { return b.tabIndex === 0; }) && bs[0]) bs[0].tabIndex = 0;
    box.addEventListener("keydown", function (e) { if (!/^Arrow/.test(e.key)) return; e.preventDefault(); var i = bs.indexOf(e.target) + (/Right|Down/.test(e.key) ? 1 : -1); bs[(i + bs.length) % bs.length].focus(); });
    return box;
  }
  function named(box, t) { box.setAttribute("aria-label", t); return box; }

  function load() {
    var mine = ++run; state = "wait";
    fetch(U + "/rest/v1/rpc/site_visit_times", { method: "POST", headers: { "Content-Type": "application/json", apikey: K, Authorization: "Bearer " + K }, body: JSON.stringify({ p_slug: C.slug, p_host: null, p: { items: st.items, options: chosen().map(function (o) { return o.id; }), party: C.t ? st.party : 1, who: st.who, from: st.from, days: 7 } }) }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (j) {
      if (mine !== run) return; if (!j) throw 0;
      j.days.forEach(function (d) { got[d.date] = d.times; });
      var open = []; for (var i = 0; i < 7; i++) if ((got[add(st.from, i)] || []).length) open.push(add(st.from, i));
      if (!open.length && look >= 0 && look < 26 && add(st.from, 7) <= C.l) { look++; st.from = add(st.from, 7); load(); return; }
      state = "ok"; if (open.indexOf(st.day) < 0) { st.day = open[0] || null; st.time = null; }
      if (st.time && got[st.day].indexOf(st.time) < 0) st.time = null;
      if (st.step === 2) draw();
    }).catch(function () { if (mine !== run) return; state = "bad"; if (st.step === 2) draw(); });
  }

  // ---- their work, and what people say
  function stars(n) { var s = el("span", null, "st"); s.setAttribute("role", "img"); s.setAttribute("aria-label", n + " out of 5 stars"); for (var i = 1; i <= 5; i++) s.innerHTML += '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"' + (i > Math.round(n) ? ' class="no"' : "") + '><path d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.6 9.4l6.5-.9z"/></svg>'; return s; }
  function count(n) { return n + (n === 1 ? " review" : " reviews"); }
  function proud() {
    if (C.rv) { var r = btn(null, "rate", function () { step(8); }); put(M, put(r, stars(C.rv.a), el("b", C.rv.a.toFixed(1)), el("u", count(C.rv.n)))); }
    if (C.ph.length) { var S = el("div", null, "shots"); S.setAttribute("role", "group"); S.setAttribute("aria-label", "Photos of our work"); C.ph.forEach(function (p, i) { var b = btn(null, null, function () { shot = i; step(9); }), im = el("img"); im.src = p.u; im.alt = p.c || "Photo " + (i + 1); im.decoding = "async"; if (i > 3) im.loading = "lazy"; im.onerror = function () { b.remove(); if (!S.children.length) S.remove(); }; put(S, put(b, im)); }); put(M, S); }
  }
  function eight() {
    put(M, el("h1", "What people say")); var s = el("div", null, "score"), t = el("div"); put(s, el("b", C.rv.a.toFixed(1)), put(t, stars(C.rv.a), el("p", count(C.rv.n), "m"))); put(M, s);
    C.rv.l.forEach(function (r) { var x = el("div", null, "rv"); put(x, stars(r.rating), el("p", r.words), el("p", [r.name, r.with ? "saw " + r.with : "", say(r.at, { month: "long", year: "numeric" }), r.visit ? "Booked here" : "On BarChata"].filter(Boolean).join(" · "), "who")); if (r.reply) { var q = el("blockquote"); put(q, el("b", C.name + ": "), document.createTextNode(r.reply)); put(x, q); } put(M, x); });
    if (C.rv.n > C.rv.l.length) put(M, el("p", C.rv.l.length ? "The rest left stars only, or are older." : "Stars only so far, no words yet.", "fine"));
    bar(null, "Back to booking", function () { history.back(); });
  }
  function nine() {
    var p = C.ph[shot], s = C.s.filter(function (x) { return x.i === p.i; })[0], w = C.w.filter(function (x) { return x.i === p.w; })[0]; if (w && s && w.s && w.s.indexOf(s.i) < 0) w = null;
    var h = el("h1", p.c || (s ? s.n : "Our work")), B1 = el("div", null, "big"), im = el("img"); im.src = p.u; im.alt = p.c || "Photo " + (shot + 1); put(M, h, put(B1, im)); if (w) put(M, el("p", "By " + w.n, "m"));
    if (C.ph.length > 1) { var T = el("div", null, "turn"), go = function (n) { return function () { shot = (shot + n + C.ph.length) % C.ph.length; draw(); }; }, a = btn("‹", null, go(-1)), z = btn("›", null, go(1)); a.setAttribute("aria-label", "Photo before"); z.setAttribute("aria-label", "Next photo"); put(M, put(T, a, el("span", (shot + 1) + " of " + C.ph.length, "m"), z)); }
    if (s) bar(function () { history.back(); }, "Book " + s.n + (w ? " with " + w.n : ""), function () { st.items = [s.i]; st.many = false; st.who = w ? w.i : C.w.length === 1 ? C.w[0].i : null; fresh(); changed(); step(groups().length ? 7 : 2); });
    else bar(null, "Back to booking", function () { history.back(); });
  }

  function one() {
    proud();
    put(M, el("h1", C.t ? "How many people?" : C.s.length ? "What would you like?" : C.place ? "Which one?" : "With who?"));
    if (C.t) { var n = []; for (var i = 1; i <= C.max; i++) n.push({ v: i, n: String(i) }); put(M, named(radios(el("div", null, "pick n"), n, st.party, function (v) { st.party = v; changed(); }), "How many people")); if (C.phone) put(M, call("More than " + C.max + "? Call us at ")); }
    if (C.s.length) {
      var L = all || C.s.length < 9 ? C.s : C.s.filter(function (x, k) { return k < 7 || st.items.indexOf(x.i) >= 0; });
      var take = function (v) { var i = st.items.indexOf(v); if (!st.many) st.items = [v]; else if (i < 0) { if (st.items.length < 4) st.items.push(v); } else if (st.items.length > 1) st.items.splice(i, 1); fresh(); if (who() && !does(who())) st.who = null; changed(); };
      if (st.many) put(M, el("p", "Pick up to 4. We book them one after the other.", "m"));
      var face = function (x) { var t = el("span", x.n); put(t, el("small", long(x.m))); return [el("i"), t, x.p ? el("em", cash(x.p)) : null]; };
      put(M, named(st.many ? ticks(L.map(function (x) { return { v: x.i, on: st.items.indexOf(x.i) >= 0, face: face(x) }; }), take, "svc many") : radios(el("div", null, "svc"), L.map(function (x) { var s = el("div"); put.apply(null, [s].concat(face(x))); return { v: x.i, node: s }; }), st.items[0], take), "Services"));
      if (L.length < C.s.length) put(M, btn("Show all " + C.s.length, "b", function () { all = true; draw(); }));
      if (C.s.length > 1) put(M, btn(st.many ? "Just one service" : "Book more than one service", "b", function () { st.many = !st.many; if (!st.many) { st.items = st.items.slice(0, 1); fresh(); changed(); } draw(); }));
    }
    var W = C.w.filter(does);
    if (C.w.length > 1 && W.length) { if (C.s.length || C.t) put(M, el("h2", C.place ? "Which one?" : "With who?")); put(M, named(radios(el("div", null, "pick"), [{ v: null, n: C.place ? "Any" : "Anyone" }].concat(W.map(function (x) { return { v: x.i, n: x.n }; })), st.who, function (v) { st.who = v; changed(); }), C.place ? "Which one" : "With who")); }
    if (groups().length) bar(null, "Next", function () { step(7); }); else bar(null, "See open times", function () { step(2); });
  }
  // rows you can tick on and off
  function ticks(list, pick, cls) { var box = el("div", null, cls); box.setAttribute("role", "group"); list.forEach(function (x) { var b = btn(null, null, function () { pick(x.v); draw(); }); put.apply(null, [b].concat(x.face)); b.setAttribute("role", "checkbox"); b.setAttribute("aria-checked", String(!!x.on)); b.dataset.k = x.v; put(box, b); }); return box; }
  function seven() {
    if (start === 7) proud();
    put(M, el("h1", "Make it yours"), el("p", what() + ", " + total(), "m"));
    groups().forEach(function (g) {
      var one = g.z === 1, put1 = function (v) { var was = st.opts[v], n = g.o.filter(function (o) { return st.opts[o.id]; }).length; if (one) { g.o.forEach(function (o) { delete st.opts[o.id]; }); if (!was || g.a) st.opts[v] = true; } else if (was) delete st.opts[v]; else if (!g.z || n < g.z) st.opts[v] = true; changed(); };
      var face = function (o) { var t = el("span", o.n); if (o.m) put(t, el("small", "+" + long(o.m))); return [el("i"), t, el("em", o.p ? "+" + cash(o.p) : o.d ? "Included" : "")]; }, on = g.o.filter(function (o) { return st.opts[o.id]; })[0];
      put(M, el("h2", g.n + (g.a ? "" : " (optional)"))); if (!one && g.z) put(M, el("p", "Pick up to " + g.z + ".", "fine"));
      put(M, named(one && g.a ? radios(el("div", null, "svc"), g.o.map(function (o) { var s = el("div"); put.apply(null, [s].concat(face(o))); return { v: o.id, node: s }; }), on ? on.id : null, put1) : ticks(g.o.map(function (o) { return { v: o.id, on: st.opts[o.id], face: face(o) }; }), put1, "svc many"), g.n));
    });
    var no = missing(); bar(ask1 ? function () { history.back(); } : null, no ? "Choose " + no.n.toLowerCase() : "See open times", function () { step(2); }, !!no);
  }
  function call(t) { var p = el("p", t, "m"), a = el("a", C.phone); a.href = "tel:" + C.phone.replace(/[^\d+]/g, ""); a.style.cssText = "font-weight:700;white-space:nowrap"; return put(p, a, document.createTextNode(".")); }

  function two() {
    if (start === 2) proud();
    put(M, el("h1", "When works?"));
    if (note) { var q = el("p", note, "err"); q.setAttribute("role", "alert"); put(M, q); }
    if (st.items.length) put(M, el("p", what() + ", " + total(), "m"));
    var last = add(st.from, 6), m1 = say(st.from, { month: "long" }), m2 = say(last, { month: "long" }), h = el("div", null, "mon"), go = function (n) { return function () { st.from = add(st.from, n); if (st.from < C.d) st.from = C.d; look = -1; st.day = st.time = null; load(); draw(); }; };
    var a = btn("‹", null, go(-7)), z = btn("›", null, go(7)); a.setAttribute("aria-label", "Earlier days"); z.setAttribute("aria-label", "Later days"); a.disabled = st.from <= C.d; z.disabled = add(st.from, 7) > C.l;
    put(M, put(h, el("b", m1 === m2 ? m1 : m1 + " and " + m2), a, z));
    var D = el("div", null, "days");
    for (var i = 0; i < 7; i++) (function (d) { var n = (got[d] || []).length, b = btn(null, null, function () { st.day = d; st.time = null; draw(); }); b.disabled = !n; b.setAttribute("aria-pressed", d === st.day); b.setAttribute("aria-label", full(d) + (n ? "" : ", nothing open")); put(D, put(b, el("small", d === C.d ? "Today" : say(d, { weekday: "short" }).replace(".", "")), el("b", String(+d.slice(8))))); })(add(st.from, i));
    put(M, D); var T = el("div"); T.setAttribute("aria-live", "polite"); T.style.cssText = "display:grid;gap:12px"; put(M, T);
    if (state === "wait") put(T, el("p", "Checking what's open…", "m"));
    else if (state === "bad") put(T, el("p", "We couldn't load the times. Check your internet.", "m"), btn("Try again", "b", function () { load(); draw(); }));
    else if (!st.day) { put(T, el("p", look > 0 ? "Nothing is open online right now." : "Nothing is open these days.", "m")); if (who() && C.w.length > 1) put(T, btn(C.place ? "Try any" : "Try anyone", "b", function () { st.who = null; changed(); draw(); })); else if (C.phone) put(T, call("Call us at ")); }
    else [["Morning", "00:00", "12:00"], ["Afternoon", "12:00", "17:00"], ["Evening", "17:00", "99:00"]].forEach(function (g) { var l = got[st.day].filter(function (t) { return t >= g[1] && t < g[2]; }); if (!l.length) return; var x = el("div", null, "times"); l.forEach(function (t) { var b = btn(clock(t), null, function () { st.time = t; note = ""; draw(); }); b.setAttribute("aria-pressed", t === st.time); put(x, b); }); put(T, el("h2", g[0]), x); });
    if (C.fill && state === "ok") put(M, btn("None of these work? Tell me if a time opens", "b", function () { step(5); }));
    bar(start !== 2 ? function () { history.back(); } : null, st.time ? "Take " + clock(st.time) : "Pick a time", function () { note = ""; step(3); }, !st.time);
  }

  function three() {
    put(M, el("h1", full(st.day) + " at " + clock(st.time)), el("p", what() + (st.items.length ? ", " + total() : ""), "m"));
    var f = el("form"); f.noValidate = true; f.id = "f"; f.style.cssText = "display:grid;gap:14px";
    var field = function (k, t, tag, o) { var l = el("label", t), i = el(tag || "input"); i.value = F[k]; i.name = k; for (var x in o) i.setAttribute(x, o[x]); i.oninput = function () { F[k] = i.value; }; put(l, i); put(f, l); return l; };
    field("n", "Your name", null, { autocomplete: "name", maxlength: 60 }); field("c", "Mobile or email", null, { autocomplete: "on", maxlength: 160, autocapitalize: "off", spellcheck: "false" });
    if (C.go) field("a", "Where should we come?", null, { autocomplete: "street-address", maxlength: 160 });
    field("o", "Anything we should know? (optional)", "textarea", { maxlength: 400, rows: 2 }); var hp = field("w", "Leave this empty", null, { tabindex: -1, autocomplete: "off" }); hp.className = "hp"; hp.setAttribute("aria-hidden", "true");
    var e = el("p", null, "err"); e.id = "e"; e.setAttribute("role", "alert"); var s = el("button"); s.type = "submit"; s.hidden = true; put(f, e, s);
    var fine = el("p", (C.policy ? C.policy + " " : "") + (C.now ? "" : "They confirm each booking, so wait for the yes. ") + "We only use your details for this booking. ", "fine"), pr = el("a", "Privacy"); pr.href = "https://barchata.com/privacy"; pr.target = "_blank"; pr.rel = "noopener"; put(f, put(fine, pr));
    f.onsubmit = function (ev) { ev.preventDefault(); send(f, e); }; put(M, f);
    bar(function () { history.back(); }, C.now ? "Book it" : "Send my request", function () { s.click(); });
  }
  function send(f, e) {
    if (sending) return; e.textContent = ""; var bad = function (t, k) { e.textContent = t; f.elements[k].focus(); }, n = F.n.trim(), c = F.c.trim(), dg = c.replace(/\D/g, ""), mail = c.indexOf("@") >= 0;
    if (n.length < 2) return bad("Type your name.", "n"); if (!c) return bad("Add your mobile or email so we can confirm.", "c");
    if (mail ? !/^\S+@\S+\.\S{2,}$/.test(c) : dg.length < 10 || dg.length > 15) return bad(mail ? "Check your email." : "Check your mobile number, or use your email.", "c");
    if (C.go && F.a.trim().length < 5) return bad("Add the address we should come to.", "a");
    sending = true; var g = B.querySelector(".go"), t = g.textContent, bk = B.querySelector(".b:not(.go)"); g.disabled = true; if (bk) bk.disabled = true; g.textContent = C.now ? "Booking…" : "Sending…";
    fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug: C.slug, items: st.items, options: chosen().map(function (o) { return o.id; }), who: st.who, party: C.t ? st.party : 1, date: st.day, time: st.time, name: n, phone: mail ? "" : c, email: mail ? c : "", address: F.a.trim(), note: F.o.trim(), web: F.w }) }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var x = new Error(j.message || ""); x.taken = j.taken; x.ours = !!j.message; throw x; } return j; }); }).then(function (j) { sending = false; made = j; step(4); }).catch(function (x) {
      sending = false; g.disabled = false; if (bk) bk.disabled = false; g.textContent = t;
      if (x.taken) { note = x.message; st.time = null; got = {}; look = -1; load(); history.back(); } else e.textContent = x.ours ? x.message : "That didn't go through. Check your internet and try again.";
    });
  }

  // nothing works for them: we tell them when someone cancels
  function want() {
    put(M, el("h1", "We'll tell you if a time opens"), el("p", what() + ". When someone cancels, you get a message. The first yes gets it.", "m"));
    var f = el("form"); f.noValidate = true; f.style.cssText = "display:grid;gap:14px"; put(M, el("h2", "What time of day?"), named(radios(el("div", null, "pick"), [["any", "Any time"], ["morning", "Morning"], ["afternoon", "Afternoon"], ["evening", "Evening"]].map(function (x) { return { v: x[0], n: x[1] }; }), part, function (v) { part = v; }), "What time of day"));
    [["n", "Your name", "name", 60], ["c", "Mobile or email", "on", 160]].forEach(function (x) { var l = el("label", x[1]), i = el("input"); i.name = x[0]; i.value = F[x[0]]; i.autocomplete = x[2]; i.maxLength = x[3]; i.autocapitalize = x[0] === "c" ? "off" : "words"; i.oninput = function () { F[x[0]] = i.value; }; put(l, i); put(f, l); });
    var hp = el("label", "Leave this empty", "hp"), hi = el("input"); hi.tabIndex = -1; hi.autocomplete = "off"; hi.oninput = function () { F.w = hi.value; }; hp.setAttribute("aria-hidden", "true"); put(hp, hi);
    var e = el("p", null, "err"), s = el("button"), fine = el("p", "We only message you about open times here. You can stop it any time. ", "fine"), pr = el("a", "Privacy"); e.setAttribute("role", "alert"); s.type = "submit"; s.hidden = true; pr.href = "https://barchata.com/privacy"; pr.target = "_blank"; pr.rel = "noopener"; put(f, hp, e, s, put(fine, pr));
    f.onsubmit = function (ev) {
      ev.preventDefault(); if (sending) return; e.textContent = ""; var n = F.n.trim(), c = F.c.trim(), mail = c.indexOf("@") >= 0, bad = function (t, k) { e.textContent = t; f.elements[k].focus(); };
      if (n.length < 2) return bad("Type your name.", "n"); if (mail ? !/^\S+@\S+\.\S{2,}$/.test(c) : c.replace(/\D/g, "").length < 10) return bad("Check your mobile number or email.", "c");
      sending = true; var g = B.querySelector(".go"), k = B.querySelector(".b:not(.go)"); g.disabled = k.disabled = true; g.textContent = "Saving…";
      fetch(API.replace(/\/site$/, "/spot"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ do: "want", slug: C.slug, items: st.items, options: chosen().map(function (o) { return o.id; }), who: st.who, party: C.t ? st.party : 1, part: part, name: n, phone: mail ? "" : c, email: mail ? c : "", web: F.w }) }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.message || ""); return j; }); }).then(function (j) { sending = false; wanted = j.to; try { history.replaceState({ s: 2 }, ""); } catch (x) { /* fine without */ } st.step = 6; draw(true); }).catch(function (x) { sending = false; g.disabled = k.disabled = false; g.textContent = "Tell me"; e.textContent = x.message && x.message !== "Failed to fetch" && !/network|load failed/i.test(x.message) ? x.message : "That didn't go through. Check your internet and try again."; });
    };
    put(M, f); bar(function () { history.back(); }, "Tell me", function () { s.click(); });
  }
  function wantDone() {
    var k = el("div", null, "ok"), E = el("div", null, "end"); k.innerHTML = '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg>';
    put(E, k, el("h1", "We'll let you know"), el("p", what(), "w"), el("p", "If a time opens before " + full(add(wanted, 1)) + ", you get a message. You're not booked yet.", "m"), btn("Back to the open times", "b", function () { st.step = 2; look = -1; load(); draw(true); })); put(M, E); B.hidden = true;
  }

  function done() {
    var j = made, k = el("div", null, "ok"), E = el("div", null, "end"); k.innerHTML = '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg>';
    var w = C.t || st.items.length ? full1() : "Booking", first = F.n.trim().split(/\s+/)[0], l = el("p", full(j.date) + " at " + clock(j.time), "w"); put(l, el("br"), document.createTextNode(w + (j.with ? " with " + j.with : "")));
    var sent = j.sent === "text" ? "We texted you the details." : j.sent ? "We emailed you the details." : "";
    put(E, k, el("h1", j.confirmed ? "You're booked, " + first : "Request sent, " + first), l, el("p", (j.confirmed ? sent || "Take a screenshot so you have the details." : C.name + " will confirm it soon. " + sent) + " Booking number " + j.ref.replace(/-/g, "\u2011") + ".", "m"));
    if (j.confirmed) {
      var s = j.date.replace(/-/g, "") + "T" + j.time.replace(":", "") + "00", z = new Date(new Date(j.date + "T" + j.time + ":00Z").getTime() + j.minutes * 6e4).toISOString().replace(/[-:]/g, "").slice(0, 15), a = el("a", "Add to my calendar", "b ink"), t = function (x) { return x.replace(/[,;\\]/g, "\\$&"); };
      if (/iPhone|iPad|Macintosh/.test(navigator.userAgent)) { a.href = "data:text/calendar;charset=utf-8," + encodeURIComponent(["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//BarChata//Bookings//EN", "BEGIN:VEVENT", "UID:" + j.ref + "@barchata.com", "DTSTAMP:" + new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z", "DTSTART:" + s, "DTEND:" + z, "SUMMARY:" + t(w + " at " + C.name), "LOCATION:" + t(C.where), "END:VEVENT", "END:VCALENDAR"].join("\r\n")); a.download = "booking.ics"; }
      else { a.href = "https://calendar.google.com/calendar/render?action=TEMPLATE&text=" + encodeURIComponent(w + " at " + C.name) + "&dates=" + s + "/" + z + "&details=" + encodeURIComponent("Booking " + j.ref) + "&location=" + encodeURIComponent(C.where); a.target = "_blank"; a.rel = "noopener"; }
      put(E, a);
    }
    if (j.code) { var ch = el("a", C.fill ? "Move, cancel, or get a sooner time" : "Move or cancel it", "b"); ch.href = "/booking/" + j.code; put(E, ch); }
    put(E, btn("Book another", "b", function () { location.reload(); })); put(M, E); B.hidden = true;
  }
  function bar(back, t, f, off) { B.textContent = ""; B.hidden = false; if (back) put(B, btn("Back", "b", back)); var g = btn(t, "b go", f); g.disabled = !!off; put(B, g); }
  function draw(moved) { var id = document.activeElement, keep = !moved && id && M.contains(id) ? id.getAttribute("aria-label") || id.textContent : null; M.textContent = ""; [null, one, two, three, done, want, wantDone, seven, eight, nine][st.step](); if (moved) { window.scrollTo(0, 0); M.focus({ preventScroll: true }); } else if (keep) [].some.call(M.querySelectorAll("button"), function (b) { if ((b.getAttribute("aria-label") || b.textContent) === keep && !b.disabled) { b.focus({ preventScroll: true }); return true; } return false; }); }
  fresh(); load(); draw();
}

module.exports = async (req, res) => {
  const out = (code, html, cache) => { res.statusCode = code; res.setHeader("Content-Type", "text/html; charset=utf-8"); res.setHeader("Cache-Control", cache); res.end(html); };
  const sorry = (code, h, t) => out(code, shell({ title: h, accent: "#16150F", body: `<style>:root{--a:var(--ink);--on:var(--bg)}</style><div class="p"><main><div class="end"><h1>${h}</h1><p class="m">${t}</p></div></main>${by}</div>` }), "no-store");
  const slug = String(new URL(req.url, "https://barchata.com").searchParams.get("slug") || "").toLowerCase();
  if (!/^[a-z0-9-]{2,60}$/.test(slug)) return sorry(404, "We can't find that booking page", "Check the link, or ask the business for a new one.");
  try {
    const r = await fetch(`${URL_}/rest/v1/rpc/book_link_public`, { method: "POST", headers: { "Content-Type": "application/json", apikey: ANON, Authorization: `Bearer ${ANON}` }, body: JSON.stringify({ p_slug: slug }) });
    if (!r.ok) throw new Error(`book_link_public ${r.status}`);
    const d = await r.json();
    if (!d || !d.book) return sorry(404, "Online booking isn't open here", "Call the business to book. If this is your business, switch the link on in BarChata Biz, under Bookings.");
    return out(200, page(d, slug), "public, s-maxage=30, stale-while-revalidate=60");
  } catch (e) { console.error("booking page", e); return sorry(502, "This page didn't load", "Try again in a moment."); }
};
module.exports.page = page;
module.exports.kit = { esc, js, shell, by, URL_, API, ANON };
