// barchata.com/spot/<code>: a time opened up, and this person asked to be told (Dec 30, 2026). The first yes gets it. Opening the page
// changes nothing. If they have a later booking, saying yes moves it; saying no keeps it.
const { esc, js, shell, by, URL_, API, ANON } = require("./book.js").kit;
const SPOT = API.replace(/\/site$/, "/spot");
const CSS = `<style>.when{font-size:46px;line-height:1;letter-spacing:-.035em}.now{padding:14px 16px;border-radius:16px;border:1px solid var(--line);background:var(--card)}.quiet{min-height:48px;text-decoration:underline;color:var(--mute);font-size:15px;align-self:flex-start}@media(max-width:350px){.when{font-size:36px}}</style>`;

function page(d, code) {
  const v = d.venue || {}, accent = /^#[0-9a-fA-F]{6}$/.test(v.colour || "") ? v.colour : "#16150F";
  const plain = accent === "#16150F" ? "<style>:root{--a:var(--ink);--on:var(--bg)}</style>" : "";
  const logo = /^https:\/\//.test(v.logo || "") ? `<img src="${esc(v.logo)}" alt="">` : `<i aria-hidden="true">${esc((String(v.name || "B").match(/[\p{L}\p{N}]/u) || ["B"])[0].toUpperCase())}</i>`;
  return shell({ title: `A time opened at ${v.name || "the business"}`, accent, index: false,
    body: `${plain}${CSS}<div class="p"><header class="top">${logo}<div><b>${esc(v.name)}</b><small>${d.first ? `For ${esc(d.first)}` : ""}</small></div><button type="button" id="mode" aria-label="Switch light or dark"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/></svg></button></header>
<main id="m" tabindex="-1"><p class="m">Checking if it's still open…</p><noscript><p>Turn on JavaScript to take it${v.phone ? `, or call ${esc(v.phone)}` : ""}.</p></noscript></main><div class="bar" id="bar" hidden></div>${by}</div>
<script>(${client.toString()})(${js(d)},${js(code)},${js(URL_)},${js(ANON)},${js(SPOT)})</script>` });
}

/* istanbul ignore next: runs in the visitor's browser */
function client(D, code, U, K, SPOT) {
  var M = document.getElementById("m"), B = document.getElementById("bar"), root = document.documentElement, busy = false, sent = "", err = "", kept = false;
  document.getElementById("mode").onclick = function () { var x = root.dataset.mode === "dark" ? "light" : "dark"; root.dataset.mode = x; try { localStorage.setItem("bc_book_mode", x); } catch (e) { /* private window */ } };
  var el = function (t, x, c) { var n = document.createElement(t); if (x != null) n.textContent = x; if (c) n.className = c; return n; }, put = function (p) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) p.appendChild(arguments[i]); return p; };
  var btn = function (x, c, f) { var b = el("button", x, c); b.type = "button"; b.onclick = f; return b; }, link = function (x, c, h) { var a = el("a", x, c); a.href = h; return a; };
  var day = function (d) { return new Date(d + "T00:00:00Z").toLocaleDateString("en-CA", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).replace(/\./g, ""); }, clock = function (t) { var h = +t.slice(0, 2); return ((h + 11) % 12 + 1) + ":" + t.slice(3) + (h % 24 < 12 ? " AM" : " PM"); };
  var at = function (x) { return day(x.date) + " at " + clock(x.time); }, rpc = function (f) { return fetch(U + "/rest/v1/rpc/" + f, { method: "POST", headers: { "Content-Type": "application/json", apikey: K, Authorization: "Bearer " + K }, body: JSON.stringify({ p_code: code }) }).then(function (r) { if (!r.ok) throw 0; return r.json(); }); };
  var what = D.what + (D.with ? " with " + D.with : "") + (D.price_cents ? ", $" + (D.price_cents / 100).toFixed(D.price_cents % 100 ? 2 : 0) : "");
  function end(good, h, t, more) { var E = el("div", null, "end"); if (good) { var k = el("div", null, "ok"); k.innerHTML = '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg>'; put(E, k); } put(E, el("h1", h), el("p", t, "m")); more.forEach(function (x) { put(E, x); }); put(M, E); }
  var mine = function (t) { return D.mine ? link(t, "b ink", "/booking/" + D.mine) : null; }, book = function (t) { return D.book ? link(t, "b", "/book/" + D.book) : null; };
  function draw() {
    M.textContent = ""; B.textContent = ""; B.hidden = true;
    if (D.state === "yours") end(true, D.sure ? "It's yours" : "They're holding it for you", at(D) + ", " + what + "." + (D.sure ? "" : " They'll confirm it soon.") + (sent ? " " + sent : ""), [mine("See my booking")]);
    else if (D.state === "stopped") end(false, "We'll stop telling you", D.now ? "You're still booked " + at(D.now) + "." : "You won't get messages about open times here.", [D.now ? mine("See my booking") : book("See open times")]);
    else if (D.state === "gone") end(false, "This one is gone", D.now ? "Someone was faster. Nothing changed: you're still booked " + at(D.now) + ". We'll tell you if another time opens." : "Someone was faster. We'll tell you if another time opens.", [D.now ? mine("See my booking") : null, book("See open times")]);
    else if (kept) end(true, "You kept your time", "Nothing changed. You're still booked " + at(D.now) + ".", [mine("See my booking"), btn("I changed my mind", "b", function () { kept = false; draw(); })]);
    else {
      var h = el("h1", null, "when"); put(h, document.createTextNode(day(D.date)), el("br"), document.createTextNode(clock(D.time)));
      put(M, el("p", D.now ? "A sooner time just opened" : "A time just opened", "m"), h, el("p", what));
      if (err) { var p = el("p", err, "err"); p.setAttribute("role", "alert"); put(M, p); }
      if (D.now) put(M, put(el("div", null, "now"), el("p", "You're booked " + at(D.now) + " now."), el("p", "Take this one and we move you.", "m")));
      put(M, el("p", "A few people may have got this. The first yes gets it.", "m"), btn("Stop telling me about open times", "quiet", function () { if (busy) return; busy = true; rpc("offer_stop").then(function () { D.state = "stopped"; }).catch(function () { err = "That didn't go through. Try again."; }).then(function () { busy = false; draw(); }); }));
      B.hidden = false; if (D.now) put(B, btn("Keep mine", "b", function () { kept = true; draw(); })); put(B, btn("I'll take it", "b go", take));
    }
    M.focus({ preventScroll: true });
  }
  function take() {
    if (busy) return; busy = true; err = ""; [].forEach.call(document.querySelectorAll(".bar button,main button"), function (b) { b.disabled = true; }); B.querySelector(".go").textContent = "Booking…";
    fetch(SPOT, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ do: "take", code: code }) }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; }); }).then(function (r) {
      if (!r.ok && !r.j.gone) throw 0; if (r.ok) sent = r.j.sent === "text" ? "We texted you the details." : r.j.sent ? "We emailed you the details." : "";
      return rpc("offer_info").then(function (d) { D = d || D; if (r.ok) D.state = "yours"; }).catch(function () { D.state = r.ok ? "yours" : "gone"; });
    }).catch(function () { err = "That didn't go through. Check your internet and try again."; }).then(function () { busy = false; draw(); });
  }
  draw();
}

module.exports = async (req, res) => {
  const out = (code, html) => { res.statusCode = code; res.setHeader("Content-Type", "text/html; charset=utf-8"); res.setHeader("Cache-Control", "private, no-store"); res.setHeader("Referrer-Policy", "no-referrer"); res.setHeader("X-Robots-Tag", "noindex, nofollow"); res.setHeader("X-Frame-Options", "DENY"); res.end(html); };
  const sorry = (code, h, t) => out(code, shell({ title: h, accent: "#16150F", body: `<style>:root{--a:var(--ink);--on:var(--bg)}</style><div class="p"><main><div class="end"><h1>${h}</h1><p class="m">${t}</p></div></main>${by}</div>` }));
  const code = String(new URL(req.url, "https://barchata.com").searchParams.get("code") || "").toLowerCase();
  if (!/^[0-9a-f]{24}$/.test(code)) return sorry(404, "We can't find that offer", "Open the link from your message again, or call the business.");
  try {
    const r = await fetch(`${URL_}/rest/v1/rpc/offer_info`, { method: "POST", headers: { "Content-Type": "application/json", apikey: ANON, Authorization: `Bearer ${ANON}` }, body: JSON.stringify({ p_code: code }) });
    if (!r.ok) throw new Error(`offer_info ${r.status}`);
    const d = await r.json();
    return d ? out(200, page(d, code)) : sorry(404, "We can't find that offer", "Open the link from your message again, or call the business.");
  } catch (e) { console.error("offer page", e.message); return sorry(502, "This page didn't load", "Try again in a moment."); }
};
