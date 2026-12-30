// barchata.com/booking/<code>: the client's own page for one booking (Dec 30, 2026). They move it or cancel it without calling.
// The code is long and secret and only goes to the person who booked. Opening the page changes nothing; every change takes a tap.
const { esc, js, shell, by, URL_, API, ANON } = require("./book.js").kit;
const CHANGE = API.replace(/\/site$/, "/change");

const CSS = `<style>.when{font-size:42px;line-height:1.02;letter-spacing:-.035em}.act{display:flex;align-items:center;gap:14px;width:100%;min-height:70px;padding:10px 16px;border-radius:16px;border:1px solid var(--line);background:var(--card);text-align:left;text-decoration:none}.act svg{flex:none}.act b{display:block;font-size:17px}.act small{display:block;font-size:14.5px;color:var(--mute)}
.said{padding:13px 16px;border-radius:14px;background:var(--card);border:1px solid var(--ink);font-weight:600}.rows{border-top:1px solid var(--line);border-bottom:1px solid var(--line);padding:12px 0;display:grid;gap:6px}.rows div{display:flex;justify-content:space-between;gap:16px}.rows b{text-align:right;overflow-wrap:anywhere}.sw{flex:none;margin-left:auto;width:50px;height:30px;border-radius:99px;background:var(--mute);position:relative}.sw:after{content:"";position:absolute;top:3px;left:3px;width:24px;height:24px;border-radius:50%;background:var(--card);transition:transform .15s}[aria-checked=true] .sw{background:var(--ink)}[aria-checked=true] .sw:after{transform:translateX(20px)}.five{display:flex;gap:4px;margin:0 -6px}.five button{width:52px;height:52px;display:grid;place-items:center;color:var(--line)}.five button.on{color:#B45309}[data-mode=dark] .five button.on{color:#FBBF24}.five svg{width:38px;height:38px}.how{display:grid;gap:12px;padding:16px;border-radius:18px;background:var(--card);border:1px solid var(--line)}.how h2{margin:0;font-size:20px}.how textarea{background:var(--bg)}.how .b{border:0;background:var(--ink);color:var(--bg)}.how .b:disabled{opacity:.45}.how blockquote{margin:0;padding:12px 14px;border-radius:14px;background:var(--bg);overflow-wrap:anywhere}.lnk{padding:0;min-height:44px;text-decoration:underline;text-underline-offset:3px;color:var(--mute);width:fit-content}@media(prefers-reduced-motion:reduce){.sw:after{transition:none}}@media(max-width:350px){.when{font-size:34px}}</style>`;

function page(d, code) {
  const v = d.venue || {}, accent = /^#[0-9a-fA-F]{6}$/.test(v.colour || "") ? v.colour : "#16150F";
  const plain = accent === "#16150F" ? "<style>:root{--a:var(--ink);--on:var(--bg)}</style>" : "";
  const logo = /^https:\/\//.test(v.logo || "") ? `<img src="${esc(v.logo)}" alt="">` : `<i aria-hidden="true">${esc((String(v.name || "B").match(/[\p{L}\p{N}]/u) || ["B"])[0].toUpperCase())}</i>`;
  return shell({ title: `Your booking at ${v.name || "the business"}`, accent, index: false,
    body: `${plain}${CSS}<div class="p"><header class="top">${logo}<div><b>${esc(v.name)}</b><small>Your booking</small></div><button type="button" id="mode" aria-label="Switch light or dark"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/></svg></button></header>
<main id="m" tabindex="-1"><p class="m">Loading your booking…</p><noscript><p>Turn on JavaScript to change your booking${v.phone ? `, or call ${esc(v.phone)}` : ""}.</p></noscript></main><div class="bar" id="bar" hidden></div>${by}</div>
<script>(${client.toString()})(${js(d)},${js(code)},${js(URL_)},${js(ANON)},${js(CHANGE)})</script>` });
}

/* istanbul ignore next: runs in the visitor's browser */
function client(D, code, U, K, CHANGE) {
  var M = document.getElementById("m"), B = document.getElementById("bar"), root = document.documentElement;
  document.getElementById("mode").onclick = function () { var x = root.dataset.mode === "dark" ? "light" : "dark"; root.dataset.mode = x; try { localStorage.setItem("bc_book_mode", x); } catch (e) { /* private window */ } };
  var el = function (t, x, c) { var n = document.createElement(t); if (x != null) n.textContent = x; if (c) n.className = c; return n; }, put = function (p) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) p.appendChild(arguments[i]); return p; };
  var btn = function (x, c, f) { var b = el("button", x, c); b.type = "button"; b.onclick = f; return b; };
  var utc = function (d) { return new Date(d + "T00:00:00Z"); }, add = function (d, n) { return new Date(utc(d).getTime() + n * 864e5).toISOString().slice(0, 10); }, say = function (d, o) { o.timeZone = "UTC"; return utc(d).toLocaleDateString("en-CA", o); };
  var clock = function (t) { var h = +t.slice(0, 2); return ((h + 11) % 12 + 1) + ":" + t.slice(3) + (h % 24 < 12 ? " AM" : " PM"); }, long = function (m) { return m < 60 ? m + " min" : Math.floor(m / 60) + " h" + (m % 60 ? " " + m % 60 + " min" : ""); };
  var full = function (d) { return say(d, { weekday: "long", month: "long", day: "numeric" }); }, short = function (d) { return say(d, { weekday: "short", month: "short", day: "numeric" }).replace(/\./g, ""); };
  // open on the days around the booking they already have
  function near() { var d = add(D.date, -3); return d < D.today ? D.today : d; }
  var V = D.venue, view = "home", said = "", note = "", from = near(), day = D.date, time = null, got = {}, look = 0, run = 0, state = "wait", busy = false;
  var icon = { move: "M4 9h15M15 5l4 4-4 4M20 17H9", cancel: "M18 6L6 18M6 6l12 12", bell: "M6 9a6 6 0 1 1 12 0c0 6 2 7 2 7H4s2-1 2-7M10 20a2 2 0 0 0 4 0", late: "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z", map: "M12 21s7-6 7-11a7 7 0 1 0-14 0c0 5 7 11 7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z" };
  var go = function (v) { view = v; try { history.pushState({ v: v }, ""); } catch (e) { /* fine without */ } draw(true); };
  try { history.replaceState({ v: "home" }, ""); } catch (e) { /* fine without */ }
  window.addEventListener("popstate", function (e) { if (busy) return; view = (e.state && e.state.v) || "home"; if ((view === "move" && !D.move) || (view === "cancel" && !D.cancel)) view = "home"; draw(true); });
  var rpc = function (f, p) { return fetch(U + "/rest/v1/rpc/" + f, { method: "POST", headers: { "Content-Type": "application/json", apikey: K, Authorization: "Bearer " + K }, body: JSON.stringify(p) }).then(function (r) { if (!r.ok) throw 0; return r.json(); }); };
  var what = function () { var w = D.table ? "Table for " + D.party : D.what && !/^Party of/.test(D.what) ? D.what : "Your booking"; return w + (D.with ? " with " + D.with : "") + (D.table ? "" : ", " + long(D.minutes)); };
  function act(i, t, s, f) { var a = el(typeof f === "string" ? "a" : "button", null, "act"), x = el("span"); if (typeof f === "string") a.href = f; else { a.type = "button"; a.onclick = f; } a.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + icon[i] + '"/></svg>'; return put(a, put(x, el("b", t), s ? el("small", s) : null)); }
  function call(t) { if (!V.phone) return null; var p = el("p", t, "m"), a = el("a", V.phone); a.href = "tel:" + V.phone.replace(/[^\d+]/g, ""); a.style.cssText = "font-weight:700;white-space:nowrap"; return put(p, a, document.createTextNode(".")); }
  function when(cut) { var h = el("h1", null, "when"); put(h, document.createTextNode(short(D.date)), el("br"), document.createTextNode(clock(D.time))); if (cut) h.style.cssText = "text-decoration:line-through;text-decoration-thickness:3px;color:var(--mute)"; return h; }

  // how it was: 1 to 5 stars and a few words. They can change it from the same link.
  var RV = { r: D.review && D.review.rating || 0, w: D.review && D.review.words || "", edit: !(D.review && D.review.rating), note: "", quiet: false };
  function how() {
    var q = D.review; if (!q || !q.can) return; var X = el("section", null, "how"), S = el("div", null, "five"), names = ["Bad", "Not great", "Okay", "Good", "Great"];
    put(X, el("h2", RV.edit ? "How was it" + (D.with ? " with " + D.with : "") + "?" : "Thanks. Your review is up."));
    S.setAttribute("role", RV.edit ? "radiogroup" : "img"); S.setAttribute("aria-label", RV.edit ? "Stars" : RV.r + " out of 5 stars");
    [1, 2, 3, 4, 5].forEach(function (n) { var b = btn(null, n <= RV.r ? "on" : "", function () { if (!RV.edit) return; RV.r = n; RV.note = ""; draw(); var x = M.querySelectorAll(".five button")[n - 1]; if (x) x.focus({ preventScroll: true }); }); b.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.6 9.4l6.5-.9z"/></svg>'; if (RV.edit) { b.setAttribute("role", "radio"); b.setAttribute("aria-checked", String(n === RV.r)); b.setAttribute("aria-label", n + (n === 1 ? " star, " : " stars, ") + names[n - 1]); } else b.disabled = true; put(S, b); }); put(X, S);
    if (!RV.edit) { if (RV.w) put(X, el("p", RV.w)); if (q.reply) { var a = el("blockquote"); put(a, el("b", V.name + ": "), document.createTextNode(q.reply)); put(X, a); } put(X, btn("Change it", "lnk", function () { RV.edit = true; draw(); })); put(M, X); return; }
    if (RV.r) {
      var l = el("label", "Tell people more (optional)"), t = el("textarea"); t.maxLength = 600; t.rows = 3; t.value = RV.w; t.oninput = function () { RV.w = t.value; }; put(l, t); put(X, l, el("p", "Your first name shows with it. Please leave out anything private.", "fine"));
      var g = btn("Post my review", "b", function () { if (busy) return; busy = true; g.disabled = true; g.textContent = "Posting…";
        fetch(U + "/rest/v1/rpc/mine_review", { method: "POST", headers: { "Content-Type": "application/json", apikey: K, Authorization: "Bearer " + K }, body: JSON.stringify({ p_code: code, p_rating: RV.r, p_words: RV.w }) }).then(function (r) { return r.json().catch(function () { return null; }).then(function (j) { if (!r.ok || !j) { var e = new Error(j && j.code === "P0001" ? j.message : ""); throw e; } return j; }); })
          .then(function (j) { D.review = j; RV.w = j.words || ""; RV.edit = false; RV.note = ""; }).catch(function (e) { RV.note = e.message || "That didn't go through. Check your internet and try again."; }).then(function () { busy = false; draw(); }); });
      put(X, g);
    }
    if (RV.note) { var e = el("p", RV.note, "err"); e.setAttribute("role", "alert"); put(X, e); }
    if (!q.rating) put(X, RV.quiet ? el("p", "Okay. " + V.name + " won't ask you for reviews again.", "fine") : btn("Don't ask me for reviews", "lnk", function () { rpc("mine_review_quiet", { p_code: code }).then(function () { RV.quiet = true; draw(); }).catch(function () { RV.note = "That didn't go through. Try again."; draw(); }); }));
    put(M, X);
  }

  function home() {
    if (said) { var n = el("p", said, "said"); n.setAttribute("role", "status"); put(M, n); }
    var over = { cancelled: "This booking is cancelled.", declined: V.name + " couldn't take this booking.", done: "All done. Thanks for coming in.", missed: "This booking was missed.", past: "This booking's time has passed.", offered: V.name + " suggested another time. Open the message they sent you to answer." }[D.state];
    put(M, el("p", what(), "m"), when(D.state === "cancelled" || D.state === "declined"));
    if (over && !(said && D.state === "cancelled")) put(M, el("p", over));
    how();
    if (D.state === "asked") put(M, el("p", V.name + " still has to confirm this time. You'll hear from them soon."));
    var R = el("div", null, "rows"), row = function (a, b) { put(R, put(el("div"), el("span", a, "m"), el("b", b))); };
    if (D.deposit) row("Deposit paid", "$" + Number(D.deposit).toFixed(D.deposit % 1 ? 2 : 0)); if (V.address) row("Where", V.address); row("Booking number", D.ref.replace(/-/g, "\u2011")); put(M, R);
    if (D.state === "here") put(M, el("p", "You're checked in. They know you're here."));
    if ((D.state === "booked" || D.state === "past") && D.soon) put(M, act("late", D.state === "past" ? "I'm here" : "I'm here, or running late", "Let them know", "/here/" + encodeURIComponent(D.ref)));
    if (D.move) put(M, act("move", "Move it", D.late ? "It's close, so you can move it one time" : "Pick another day or time", function () { note = ""; if (state !== "ok") load(); go("move"); }));
    if (D.sooner != null && (D.state === "booked" || D.state === "asked")) { var w = act("bell", "Tell me if a sooner time opens", D.sooner ? "On. You'll get a message, and the first yes gets it" : "We message you when someone cancels", function () {
      if (busy) return; busy = true; rpc("mine_sooner", { p_code: code, p_on: !D.sooner }).then(function (on) { D.sooner = !!on; note = ""; }).catch(function () { note = "That didn't go through. Try again."; }).then(function () { busy = false; draw(); var x = M.querySelector("[role=switch]"); if (x) x.focus({ preventScroll: true }); });
    }); w.setAttribute("role", "switch"); w.setAttribute("aria-checked", String(!!D.sooner)); put(w, el("i", null, "sw")); put(M, w); alert1(); }
    if (D.cancel) put(M, act("cancel", D.state === "asked" ? "Cancel my request" : "Cancel", "Frees the spot for someone else", function () { note = ""; go("cancel"); }));
    if ((D.state === "booked" || D.state === "asked") && D.deposit && !D.cancel) put(M, call("You paid a deposit, so to cancel, call us at "));
    else if (D.why === "moved") put(M, call("This booking can't be moved online again. To move it, call us at "));
    else if (D.why === "call") put(M, call("To move it, call us at "));
    if (D.state === "booked" && !D.soon) put(M, el("p", "Two hours before, an \u201cI'm here\u201d button shows up on this page.", "fine"));
    if (D.book && ["cancelled", "declined", "done", "missed", "past"].indexOf(D.state) >= 0 && !(D.state === "past" && D.soon)) { var a = el("a", D.state === "done" ? "Book again" : "Book another time", "b ink"); a.href = "/book/" + D.book; put(M, a); }
  }

  function load() {
    var mine = ++run; state = "wait";
    rpc("mine_times", { p_code: code, p_from: from, p_days: 7 }).then(function (j) {
      if (mine !== run) return; if (!j) { again(); return; }
      j.days.forEach(function (d) { got[d.date] = d.times; });
      var open = []; for (var i = 0; i < 7; i++) if ((got[add(from, i)] || []).length) open.push(add(from, i));
      if (!open.length && look >= 0 && look < 26 && add(from, 7) <= D.last) { look++; from = add(from, 7); load(); return; }
      state = "ok"; if (open.indexOf(day) < 0) { day = open[0] || null; time = null; }
      if (time && got[day].indexOf(time) < 0) time = null;
      if (view === "move") draw();
    }).catch(function () { if (mine !== run) return; state = "bad"; if (view === "move") draw(); });
  }
  // something changed on their side while this page was open: show what is true now
  function again(t) { return rpc("mine_info", { p_code: code }).then(function (j) { if (!j) throw 0; D = j; V = D.venue; got = {}; from = near(); day = D.date; time = null; look = 0; run++; state = "wait"; said = t || ""; view = "home"; try { history.replaceState({ v: "home" }, ""); } catch (e) { /* fine without */ } draw(true); }).catch(function () { location.reload(); }); }

  function move() {
    put(M, el("h1", "Move it to when?"), el("p", "We keep " + short(D.date) + " at " + clock(D.time) + " for you until you pick." + (D.yes ? "" : " " + V.name + " confirms each booking, so once you ask for a new time, your old one is let go and the new one is yours when they say yes."), "m")); alert1();
    var last = add(from, 6), m1 = say(from, { month: "long" }), m2 = say(last, { month: "long" }), h = el("div", null, "mon"), turn = function (n) { return function () { from = add(from, n); if (from < D.today) from = D.today; look = -1; day = time = null; load(); draw(); }; };
    var a = btn("‹", null, turn(-7)), z = btn("›", null, turn(7)); a.setAttribute("aria-label", "Earlier days"); z.setAttribute("aria-label", "Later days"); a.disabled = from <= D.today; z.disabled = add(from, 7) > D.last;
    put(M, put(h, el("b", m1 === m2 ? m1 : m1 + " and " + m2), a, z)); var G = el("div", null, "days");
    for (var i = 0; i < 7; i++) (function (d) { var n = (got[d] || []).length, b = btn(null, null, function () { day = d; time = null; draw(); }); b.disabled = !n; b.setAttribute("aria-pressed", d === day); b.setAttribute("aria-label", full(d) + (n ? "" : ", nothing open")); put(G, put(b, el("small", d === D.today ? "Today" : say(d, { weekday: "short" }).replace(".", "")), el("b", String(+d.slice(8))))); })(add(from, i));
    put(M, G); var T = el("div"); T.setAttribute("aria-live", "polite"); T.style.cssText = "display:grid;gap:12px"; put(M, T);
    if (state === "wait") put(T, el("p", "Checking what's open…", "m"));
    else if (state === "bad") put(T, el("p", "We couldn't load the times. Check your internet.", "m"), btn("Try again", "b", function () { load(); draw(); }));
    else if (!day) put(T, el("p", look > 0 ? "Nothing else is open online right now." : "Nothing is open these days.", "m"), call("Call us at "));
    else [["Morning", "00:00", "12:00"], ["Afternoon", "12:00", "17:00"], ["Evening", "17:00", "99:00"]].forEach(function (g) { var l = got[day].filter(function (t) { return t >= g[1] && t < g[2]; }); if (!l.length) return; var x = el("div", null, "times"); l.forEach(function (t) { var b = btn(clock(t), null, function () { time = t; note = ""; draw(); }); b.setAttribute("aria-pressed", t === time); put(x, b); }); put(T, el("h2", g[0]), x); });
    bar("Keep it", time ? (D.yes ? "Move to " : "Ask for ") + clock(time) : "Pick a time", function () { send({ do: "move", date: day, time: time }, "Moving…"); }, !time);
  }
  function cancel() {
    put(M, el("h1", D.state === "asked" ? "Cancel your request?" : "Cancel this booking?"), el("p", what(), "m"), el("p", full(D.date) + " at " + clock(D.time), "w")); alert1();
    put(M, el("p", (D.late ? "It's less than " + D.hours + " hours away, so they may not fill the spot. " : "") + "Your spot opens up for someone else right away. This can't be undone.", "m"));
    if (D.move) put(M, act("move", "Move it instead", "Keep your spot until you pick a new time", function () { note = ""; if (state !== "ok") load(); go("move"); }));
    bar("Keep it", "Yes, cancel it", function () { send({ do: "cancel" }, "Cancelling…"); });
  }
  function alert1() { if (note) { var p = el("p", note, "err"); p.setAttribute("role", "alert"); put(M, p); } }
  function send(x, t) {
    if (busy) return; busy = true; x.code = code; [].forEach.call(document.querySelectorAll("main button,.bar button"), function (b) { b.disabled = true; }); B.querySelector(".go").textContent = t;
    fetch(CHANGE, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(x) }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.message || ""); e.taken = j.taken; e.gone = j.gone; throw e; } return j; }); }).then(function (j) {
      var sent = j.sent === "text" ? " We texted you." : j.sent ? " We emailed you." : "";
      return again((x.do === "cancel" ? "It's cancelled." : j.confirmed ? "It's moved." : "New time sent to " + V.name.replace(/\.$/, "") + ".") + sent).then(function () { busy = false; });
    }).catch(function (e) {
      busy = false; if (e.gone) return again(e.message); note = e.message && (e.taken !== undefined) ? e.message : "That didn't go through. Check your internet and try again.";
      if (e.taken) { time = null; got = {}; look = -1; load(); } draw(); window.scrollTo(0, 0);
    });
  }
  function bar(b, t, f, off) { B.hidden = false; var g = btn(t, "b go", f); g.disabled = !!off; put(B, btn(b, "b", function () { note = ""; history.back(); }), g); }
  function draw(moved) { var id = document.activeElement, keep = !moved && id && M.contains(id) ? id.getAttribute("aria-label") || id.textContent : null; M.textContent = ""; B.textContent = ""; B.hidden = true; ({ home: home, move: move, cancel: cancel })[view](); if (moved) { window.scrollTo(0, 0); M.focus({ preventScroll: true }); } else if (keep) [].some.call(M.querySelectorAll("button"), function (b) { if ((b.getAttribute("aria-label") || b.textContent) === keep && !b.disabled) { b.focus({ preventScroll: true }); return true; } return false; }); }
  draw();
}

module.exports = async (req, res) => {
  const out = (code, html) => { res.statusCode = code; res.setHeader("Content-Type", "text/html; charset=utf-8"); res.setHeader("Cache-Control", "private, no-store"); res.setHeader("Referrer-Policy", "no-referrer"); res.setHeader("X-Robots-Tag", "noindex, nofollow"); res.setHeader("X-Frame-Options", "DENY"); res.end(html); };
  const sorry = (code, h, t) => out(code, shell({ title: h, accent: "#16150F", body: `<style>:root{--a:var(--ink);--on:var(--bg)}</style><div class="p"><main><div class="end"><h1>${h}</h1><p class="m">${t}</p></div></main>${by}</div>` }));
  const code = String(new URL(req.url, "https://barchata.com").searchParams.get("code") || "").toLowerCase();
  if (!/^[0-9a-f]{24}$/.test(code)) return sorry(404, "We can't find that booking", "Open the link from your text or email again, or call the business.");
  try {
    const r = await fetch(`${URL_}/rest/v1/rpc/mine_info`, { method: "POST", headers: { "Content-Type": "application/json", apikey: ANON, Authorization: `Bearer ${ANON}` }, body: JSON.stringify({ p_code: code }) });
    if (!r.ok) throw new Error(`mine_info ${r.status}`);
    const d = await r.json();
    return d ? out(200, page(d, code)) : sorry(404, "We can't find that booking", "Open the link from your text or email again, or call the business.");
  } catch (e) { console.error("client booking page", e.message); return sorry(502, "This page didn't load", "Try again in a moment."); }
};
