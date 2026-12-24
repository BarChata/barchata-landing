/* barchata.com/bargrub: order food ahead and pick it up (Dec 22, 2026, Register #7 step 2).
 *   /bargrub               places taking orders, your live order and past ones
 *   /bargrub/<business>    menu and cart
 *   /bargrub/order/<id>    follow an order: answered, being made, ready, with the pickup code
 * Anyone can look. Ordering needs a BarChata account (same sign-in as barchata.com/app). Prices, tax and pickup times are
 * worked out again on the server (bargrub_place). Guests pay the business at pickup. No alcohol.
 * Dec 24, 2026: same look as BarGrub in the app (search, photos, + to add, cart before opening, order again). */
(function () {
  var cfg = window.BC_CONFIG || {};
  var sb = window.supabase.createClient(cfg.url, cfg.anonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'bc-web-auth' } });
  var app = document.getElementById('app'), sheetEl = document.getElementById('sheet');
  var ID = '([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})', path = location.pathname.replace(/\/$/, '').toLowerCase();
  var mv = path.match(new RegExp('^/bargrub/' + ID + '$')), mo = path.match(new RegExp('^/bargrub/order/' + ID + '$'));
  var view = mo ? 'order' : mv ? 'venue' : 'home', vid = mv && mv[1], oid = mo && mo[1];
  var info = null, places = null, orders = [], user = null, sheet = null, cat = null, sending = false, pos = null, meFilled = false, q = '', onlyOpen = false, redo = (location.search.match(new RegExp('[?&]again=' + ID)) || [])[1];
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var money = function (c) { return '$' + ((c || 0) / 100).toFixed(2); };
  var read = function (k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  var save = function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } };
  var K_CART = 'bc_bg_cart_' + vid, saved = vid ? read(K_CART, null) : null;
  var cart = saved && Date.now() - saved.at < 6 * 3600e3 ? saved.lines : [];
  var me = { name: read('bc_bg_name', ''), phone: read('bc_bg_phone', ''), allergy: '', note: '', slot: '' };
  var pendingKey = saved && cart.length ? saved.key || null : null; // kept until the server answers: "Try again" is the same order
  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    var b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    var h = Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }
  function rpc(name, args) {
    return sb.rpc(name, args || {}).then(function (r) {
      if (!r.error) return r.data;
      if (r.error.code === 'P0001') throw { message: r.error.message };
      if (!r.status) throw { net: true, message: 'No connection. Check your internet and try again.' };
      throw { message: 'Something went wrong. Please try again.' };
    }, function () { throw { net: true, message: 'No connection. Check your internet and try again.' }; });
  }
  function toast(t) { var e = document.getElementById('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(function () { e.classList.remove('on'); }, 3000); }
  function said(t) { var e = document.getElementById('toast'); if (!e.classList.contains('on')) e.textContent = t; } // screen readers hear it; everyone else sees the count
  var svg = function (p) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>'; };
  var I = { back: svg('<path d="m15 18-6-6 6-6"/>'), clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'), pin: svg('<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>'), check: svg('<path d="M20 6 9 17l-5-5"/>'), x: svg('<path d="M18 6 6 18M6 6l12 12"/>'), bag: svg('<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18M16 10a4 4 0 0 1-8 0"/>'), search: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'), plus: svg('<path d="M12 5v14M5 12h14"/>'), go: svg('<path d="m9 18 6-6-6-6"/>'), wallet: svg('<path d="M20 7H5a2 2 0 0 1 0-4h13v4M3 5v14a2 2 0 0 0 2 2h15V7"/><path d="M16 14h.01"/>'), bell: svg('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10.3 21a2 2 0 0 0 3.4 0"/>'), fork: svg('<path d="M3 2v7a3 3 0 0 0 6 0V2M6 2v20M21 15V2a5 5 0 0 0-5 5v6a2 2 0 0 0 2 2h3Zm0 0v7"/>'), pan: svg('<path d="M6 13.9A4 4 0 0 1 7.4 6a5 5 0 0 1 9.2 0A4 4 0 0 1 18 13.9V21H6Z"/><path d="M6 17h12"/>') };
  // dark / light: follows the phone until the guest picks one (shared with the table page)
  var root = document.documentElement, mq = window.matchMedia ? matchMedia('(prefers-color-scheme: light)') : null;
  var isLight = function () { return root.dataset.look ? root.dataset.look === 'light' : !!(mq && mq.matches); };
  function tint() { document.querySelectorAll('meta[name="theme-color"]').forEach(function (x) { x.content = isLight() ? '#F2F2F7' : '#0A0A0E'; }); }
  var L0 = read('bc_t_look', null); if (L0 === 'light' || L0 === 'dark') { root.dataset.look = L0; tint(); }
  function lookBtn() { return '<button class="look" data-look-btn aria-label="' + (isLight() ? 'Dark screen' : 'Light screen') + '">' + svg(isLight() ? '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>' : '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>') + '</button>'; }
  if (mq && mq.addEventListener) mq.addEventListener('change', function () { paint(); });
  var POWERED = '<a class="pw" href="https://barchata.com"><img src="/assets/barchata-icon.png" alt="">Part of BarChata</a>';
  // Why this place can't take the order right now
  function shut(p) {
    var w = stateText(p), n = info.venue.name;
    if (p.state === 'closed') return { btn: w, why: w === 'Closed' ? n + ' is closed for online orders. Your order is saved here.' : w + '. Your order is saved, so you can send it then.' };
    if (p.state === 'paused') return { btn: 'Paused for now', why: n + ' is busy and paused online orders for a bit. Your order is saved.' };
    return { btn: 'Not taking orders yet', why: info.venue.is_demo ? 'Open the register on the iPad and leave it open. This turns on within a minute.' : n + ' can\'t take online orders right now. Your order is saved.' };
  }
  var pic = function (u, cls, icon) { u = safeUrl(u); return '<span class="' + cls + '">' + (u ? '<img src="' + esc(u) + '" alt="" loading="lazy">' : icon) + '</span>'; };
  var safeUrl = function (u) { return /^https:\/\//.test(u || '') ? u : null; };
  var time = function (iso, tz) { try { return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz }); } catch (e) { return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); } };
  var hm = function (t) { var h = +t.slice(0, 2), m = t.slice(3); return (h % 12 || 12) + (m === '00' ? '' : ':' + m) + (h < 12 ? ' AM' : ' PM'); };
  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  function opens(p) { // "Opens 11 AM", "Opens Friday 5 PM"
    for (var n = 0; n < 8; n++) { var d = (p.dow + n) % 7, h = (p.hours || {})[d]; if (h && (n || h[0] > p.local)) return 'Opens ' + (n === 0 ? '' : n === 1 ? 'tomorrow ' : DAYS[d] + ' ') + hm(h[0]); }
    return 'Closed';
  }
  var stateText = function (p) { return p.state === 'open' ? 'About ' + p.prep_minutes + ' min' : p.state === 'closed' ? opens(p) : p.state === 'paused' ? 'Back soon' : 'Not taking orders'; };
  var LIVE = ['sent', 'accepted', 'ready'];
  var liveOrder = function () { return orders.filter(function (o) { return LIVE.indexOf(o.status) >= 0; })[0]; };

  // ---------------------------------------------------------------- menu maths (the server has the final say)
  var itemOf = function (id) { return info.items.filter(function (i) { return i.id === id; })[0]; };
  var unit = function (i) { return i.now_cents != null ? i.now_cents : i.price_cents; };
  function optCents(i, picked) { var t = 0; i.groups.forEach(function (g) { g.options.forEach(function (o) { if (picked.indexOf(o.id) >= 0) t += o.price_cents; }); }); return t; }
  var lineCents = function (l) { var i = itemOf(l.id); return i ? (unit(i) + optCents(i, l.opts)) * l.q : 0; };
  var cartCents = function () { return cart.reduce(function (a, l) { return a + lineCents(l); }, 0); };
  var cartCount = function () { return cart.reduce(function (a, l) { return a + l.q; }, 0); };
  var taxCents = function () { return info.taxes.reduce(function (a, t) { return a + Math.round(t.rate * cart.reduce(function (b, l) { return b + (t.groups.indexOf(itemOf(l.id).tax_group) >= 0 ? lineCents(l) : 0); }, 0)); }, 0); };
  function optNames(i, picked) { var n = []; i.groups.forEach(function (g) { g.options.forEach(function (o) { if (picked.indexOf(o.id) >= 0) { if (!o.is_default) n.push(o.name); } else if (o.is_default && o.available && !(g.max === 1 && g.options.some(function (x) { return picked.indexOf(x.id) >= 0; }))) n.push('No ' + o.name); }); }); return n; }
  function sendOpts(i, picked) { // included choices the guest took off are sent as "no"
    var out = [];
    i.groups.forEach(function (g) {
      var any = g.options.some(function (o) { return picked.indexOf(o.id) >= 0; });
      g.options.forEach(function (o) { if (picked.indexOf(o.id) >= 0) out.push({ id: o.id }); else if (o.is_default && o.available && !(g.max === 1 && any)) out.push({ id: o.id, pre: 'no' }); });
    });
    return out;
  }
  var missing = function (i, picked) { return i.groups.filter(function (g) { return g.options.filter(function (o) { return picked.indexOf(o.id) >= 0; }).length < g.min; }); };
  function setCart() { save(K_CART, { at: Date.now(), lines: cart, key: pendingKey }); }
  function dropGone() {
    var n = cart.length;
    cart = cart.filter(function (l) { var i = itemOf(l.id); if (!i || i.sold_out) return false; var ok = []; i.groups.forEach(function (g) { g.options.forEach(function (o) { if (o.available) ok.push(o.id); }); }); return l.opts.every(function (o) { return ok.indexOf(o) >= 0; }) && !missing(i, l.opts).length; });
    if (cart.length < n) { pendingKey = null; setCart(); toast('Something in your order is no longer available'); }
    if (me.slot && info.slots.indexOf(me.slot) < 0) me.slot = '';
  }
  var defaults = function (i) { var p = []; i.groups.forEach(function (g) { g.options.forEach(function (o) { if (o.is_default && o.available) p.push(o.id); }); }); return p; };
  function putIn(l) { // the same dish with the same choices adds up on one line
    var sig = l.opts.slice().sort().join(), same = cart.filter(function (x) { return x.id === l.id && x.note === l.note && x.opts.slice().sort().join() === sig; })[0];
    if (same) same.q = Math.min(20, same.q + l.q); else if (cart.length >= 30) { toast('That\'s the most one order can hold'); return false; } else cart.push(l);
    pendingKey = null; setCart(); return true;
  }
  function orderAgain(o) { // a past order, matched by name to today's menu
    var left = [], lines = [];
    o.lines.forEach(function (l) {
      var i = info.items.filter(function (x) { return x.name === l.name; })[0], ok = !!i && !i.sold_out, opts = i ? defaults(i) : [];
      if (ok) l.options.forEach(function (label) {
        var no = label.slice(0, 3) === 'No ', want = no ? label.slice(3) : label, g = i.groups.filter(function (x) { return x.options.some(function (y) { return y.name === want; }); })[0], op = g && g.options.filter(function (y) { return y.name === want; })[0];
        if (!op || (!no && !op.available)) { ok = false; return; }
        opts = opts.filter(function (x) { return x !== op.id && !(!no && g.max === 1 && g.options.some(function (y) { return y.id === x; })); });
        if (!no) opts.push(op.id);
      });
      if (ok && !missing(i, opts).length) lines.push({ id: i.id, q: Math.min(20, l.quantity), opts: opts, note: l.note || '' }); else left.push(l.name);
    });
    if (lines.length) { lines.forEach(putIn); paint(); openSheet({ kind: 'cart' }); }
    if (left.length) toast('Not on the menu today: ' + left.join(', '));
  }

  // ---------------------------------------------------------------- pages
  function top(back) { return '<div class="top">' + (back ? '<a class="back" href="/bargrub" aria-label="All places">' + I.back + '</a>' : '') + '<a class="logo" href="/bargrub"><img src="/assets/barchata-icon.png" alt=""><span>Bar<b>Grub</b></span></a>' + lookBtn() + '</div>'; }
  function message(h, p, btn) { app.innerHTML = top(view !== 'home') + '<div class="center" style="min-height:60dvh"><h1>' + h + '</h1><p class="sub">' + p + '</p>' + (btn || '') + '</div>'; }
  var TXT = {
    sent: ['wait', I.clock, 'Waiting for an answer', 1], accepted: ['', I.pan, 'Being made', 2], ready: ['', I.bag, 'Ready for pickup', 3], picked_up: ['', I.check, 'Picked up. Enjoy!', 4],
    declined: ['bad', I.x, 'They couldn\'t take it', 0], cancelled: ['bad', I.x, 'Order cancelled', 0]
  };
  function liveCard() {
    var o = liveOrder(); if (!o) return '';
    return '<a class="live' + (o.status === 'sent' ? ' wait' : '') + '" href="/bargrub/order/' + o.id + '"><div><b>' + TXT[o.status][2] + '</b><p class="sub">' + esc(o.venue) + (o.status === 'accepted' && o.ready_by ? ' · ready around ' + time(o.ready_by, o.timezone) : '') + '</p></div><span class="cd">' + esc(o.code) + '</span></a>';
  }
  function placesHtml() {
    var names = q.trim().toLowerCase(), shown = places.filter(function (p) { return (!names || p.name.toLowerCase().indexOf(names) >= 0) && (!onlyOpen || p.state === 'open'); });
    if (!shown.length) return '<div class="empty">' + I.search + '<b>' + (names ? 'No match' : 'Nothing open right now') + '</b><p class="sub">' + (names ? 'Try another name.' : 'You can still look at a menu and get your order ready.') + '</p><button class="cta q" data-all>Show all places</button></div>';
    return '<div class="places">' + shown.map(function (p) {
      var d = p.distance_m, far = d == null ? '' : d < 950 ? Math.max(50, Math.round(d / 50) * 50) + ' m' : (d / 1000).toFixed(d < 9950 ? 1 : 0) + ' km', open = p.state === 'open', logo = safeUrl(p.avatar_url), ini = esc((p.name || '?').charAt(0));
      return '<a class="pl" href="/bargrub/' + p.id + '"><div class="cvw">' + pic(p.cover_image || p.avatar_url, 'cv', I.fork) + (open ? '' : '<div class="dim"><span>' + I.clock + esc(stateText(p)) + '</span></div>') + (logo ? '<img class="lg" src="' + esc(logo) + '" alt="" loading="lazy" data-i="' + ini + '">' : '<div class="lg" aria-hidden="true">' + ini + '</div>') + '</div>' +
        '<div class="in"><div><b>' + esc(p.name) + '</b><p class="sub">' + [far, p.city, p.items ? p.items + (p.items === 1 ? ' dish' : ' dishes') : '', p.is_demo ? 'Demo, only your team sees it' : ''].filter(Boolean).map(esc).join(' · ') + '</p></div>' + (open ? '<span class="tag">' + p.prep_minutes + ' min</span>' : '') + '</div></a>';
    }).join('') + '</div>';
  }
  function savedCart() { // an order started but not sent
    var best = null;
    try { for (var n = 0; n < localStorage.length; n++) { var k = localStorage.key(n); if (k.indexOf('bc_bg_cart_') !== 0) continue; var c = read(k, null), p = c && c.lines && c.lines.length && Date.now() - c.at < 6 * 3600e3 && places.filter(function (x) { return x.id === k.slice(11); })[0]; if (p && (!best || c.at > best.at)) best = { at: c.at, p: p, n: c.lines.reduce(function (a, l) { return a + l.q; }, 0) }; } } catch (e) { /* private mode */ }
    return best;
  }
  function homeHtml() {
    var past = orders.filter(function (o) { return LIVE.indexOf(o.status) < 0; }).slice(0, 8), sc = savedCart();
    var redoable = past.filter(function (o) { return o.status === 'picked_up' && places.some(function (p) { return p.id === o.venue_id; }); }).slice(0, 6);
    return top(false) + '<h1 class="big">What are you craving?</h1>' + (places.length ? '<label class="search">' + I.search + '<input id="q" type="search" placeholder="Search places" aria-label="Search places" autocomplete="off" value="' + esc(q) + '"></label>' : '<p class="sub lead">Order ahead and skip the wait.</p>') + liveCard() +
      (sc ? '<a class="basket" href="/bargrub/' + sc.p.id + '?cart=1">' + I.bag + '<div><b>Finish your order</b><p>' + esc(sc.p.name) + ' · ' + sc.n + (sc.n === 1 ? ' item' : ' items') + '</p></div>' + I.go + '</a>' : '') +
      (redoable.length ? '<section><h2>Order again</h2><div class="redo">' + redoable.map(function (o) { return '<a href="/bargrub/' + o.venue_id + '?again=' + o.id + '">' + '<span class="dish">' + I.fork + '</span><div><b>' + esc(o.venue) + '</b><p class="sub">' + esc(o.lines.map(function (l) { return l.quantity + '×\u00a0' + l.name; }).join(', ')) + '</p></div></a>'; }).join('') + '</div></section>' : '') +
      (places.length ? '<section><div class="lh"><h2>' + (pos ? 'Near you' : 'All places') + '</h2>' + (pos ? '' : '<button class="chip" data-near>' + I.pin + 'Near me</button>') + '<button class="chip' + (onlyOpen ? ' on' : '') + '" data-open aria-pressed="' + onlyOpen + '">Open now</button></div><div id="plist">' + placesHtml() + '</div></section>' : '<div class="empty">' + I.fork + '<b>No places yet</b><p class="sub">BarGrub is just getting started. Check back soon.</p></div>') +
      (places.length < 3 ? '<div class="how">' + [[I.fork, 'Pick your food', 'Before you leave home'], [I.bell, 'Follow your order', 'See when it\'s ready'], [I.bag, 'Skip the wait', 'Show your code and pay there']].map(function (x) { return '<div><span>' + x[0] + '</span><div><b>' + x[1] + '</b><p class="sub">' + x[2] + '</p></div></div>'; }).join('') + '</div>' : '') +
      (past.length ? '<section><h2>Your past orders</h2>' + past.map(function (o) { return '<a class="past" href="/bargrub/order/' + o.id + '"><div><b>' + esc(o.venue) + '</b><p class="sub">' + new Date(o.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + (o.status === 'picked_up' ? '' : ' · ' + (o.status === 'declined' ? 'not accepted' : 'cancelled')) + ' · ' + esc(o.lines.map(function (l) { return l.quantity + '×\u00a0' + l.name; }).join(', ')) + '</p></div><em>' + money(o.total_cents) + '</em></a>'; }).join('') + '</section>' : '') +
      (user ? '' : '<p class="sub" style="text-align:center;margin-top:18px"><button class="lk" data-signin>Sign in to see your orders</button></p>') + POWERED;
  }
  function venueHtml() {
    var v = info.venue, open = info.state === 'open', ini = esc((v.name || '?').charAt(0)), url = safeUrl(v.avatar_url);
    var groups = info.categories.map(function (c) { return { id: c.id, name: c.name, items: info.items.filter(function (i) { return i.category_id === c.id; }) }; });
    var loose = info.items.filter(function (i) { return !info.categories.some(function (c) { return c.id === i.category_id; }); });
    if (loose.length) groups.push({ id: 'more', name: groups.length ? 'More' : 'Menu', items: loose });
    groups = groups.filter(function (g) { return g.items.length; });
    if (!cat && groups[0]) cat = groups[0].id;
    var where = esc([v.address, v.city].filter(Boolean).join(', ')), why = open ? '' : info.state === 'no_register' ? shut(info).why : 'Build your order now and send it when they open.';
    return '<div class="cover">' + pic(v.cover_image || v.avatar_url, 'cv', I.fork) + '<a class="rd" href="/bargrub" aria-label="All places">' + I.back + '</a>' + lookBtn() + '</div><div class="vh">' +
      (url ? '<img class="av" src="' + esc(url) + '" alt="" data-i="' + ini + '">' : '<div class="av" aria-hidden="true">' + ini + '</div>') + '<h1>' + esc(v.name) + '</h1>' + (where ? '<p class="sub">' + where + '</p>' : '') +
      '<div class="facts"><div class="' + (open ? 'ok' : 'wait') + '">' + I.clock + '<b>' + (open ? info.prep_minutes + ' min' : esc(stateText(info))) + '</b><small>' + (open ? 'Ready in about' : 'Online orders') + '</small></div><div>' + I.bag + '<b>Pickup</b><small>You collect it</small></div><div>' + I.wallet + '<b>At pickup</b><small>You pay</small></div></div>' +
      (why ? '<p class="shutn">' + I.clock + '<span>' + esc(why) + '</span></p>' : '') + liveCard() + '</div>' +
      (groups.length > 1 ? '<nav class="cats" aria-label="Menu sections">' + groups.map(function (g) { return '<button class="cat' + (g.id === cat ? ' on' : '') + '" data-cat="' + esc(g.id) + '">' + esc(g.name) + '</button>'; }).join('') + '</nav>' : '') +
      (groups.length ? groups.map(function (g) {
        return '<section id="c-' + esc(g.id) + '"><h2>' + esc(g.name) + '</h2><div class="items">' + g.items.map(function (i) {
          var n = cart.reduce(function (a, l) { return a + (l.id === i.id ? l.q : 0); }, 0), deal = i.now_cents != null && i.now_cents < i.price_cents;
          return '<div class="it' + (i.sold_out ? ' gone' : '') + '"><button class="itb" data-item="' + esc(i.id) + '"' + (i.sold_out ? ' disabled' : '') + '><div><b>' + esc(i.name) + '</b><div class="pr">' + (i.sold_out ? 'Sold out' : money(unit(i)) + (deal ? '<s>' + money(i.price_cents) + '</s><em>Special</em>' : '')) + '</div>' + (i.description ? '<p>' + esc(i.description) + '</p>' : '') + '</div>' + pic(i.image_url, 'dish', I.fork) + '</button>' +
            (i.sold_out ? '' : '<button class="plus' + (n ? ' has' : '') + '" data-plus="' + esc(i.id) + '" aria-label="Add ' + esc(i.name) + (n ? ', ' + n + ' in your order' : '') + '">' + (n || I.plus) + '</button>') + '</div>';
        }).join('') + '</div></section>';
      }).join('') : '<div class="empty">' + I.fork + '<b>Nothing to order ahead yet</b><p class="sub">This place hasn\'t picked its BarGrub items.</p></div>') + POWERED +
      (cart.length ? '<div class="cartbar"><button class="cta sp" data-cart><span class="ct">' + cartCount() + '</span><span class="gr">View your order</span><span>' + money(cartCents()) + '</span></button></div>' : '');
  }
  function orderHtml(o) {
    var t = TXT[o.status] || TXT.sent, bars = '', left = Math.max(0, Math.round((new Date(o.answer_by) - Date.now()) / 1000)), where = [o.address, o.city].filter(Boolean).join(', ');
    ['Sent', 'Being made', 'Ready', 'Picked up'].forEach(function (n, i) { bars += '<li class="' + (i < t[3] ? 'on' : '') + (i === t[3] - 1 && t[3] < 4 ? ' now' : '') + '"><i>' + (i < t[3] - 1 || t[3] === 4 ? I.check : '') + '</i>' + n + '</li>'; });
    var say = o.status === 'sent' ? esc(o.venue) + ' has <b id="left">' + mmss(left) + '</b> to answer. Wait for that before you head over.'
      : o.status === 'accepted' ? 'Ready around <b>' + time(o.ready_by, o.timezone) + '</b> at ' + esc(o.venue)
      : o.status === 'ready' ? 'It\'s waiting for you at ' + esc(o.venue) : o.status === 'picked_up' ? 'Thanks for ordering from ' + esc(o.venue) : esc(o.reason || 'Please order in person.') + (/charged/.test(o.reason || '') ? '' : ' You weren\'t charged.');
    return top(true) + '<div class="track"><div class="hero2 ' + t[0] + '" role="status"><div class="ic">' + t[1] + '</div><h1>' + t[2] + '</h1><p class="sub">' + say + '</p>' + (t[3] ? '<ol class="steps">' + bars + '</ol>' : '') +
      (o.status === 'accepted' || o.status === 'ready' ? '<div class="code"><small>Show this code when you pick up</small><b>' + esc(o.code) + '</b></div>' : '') + '</div>' +
      (o.status === 'accepted' || o.status === 'ready' ? '<div class="box"><h2>Where to go</h2><p class="sub">' + esc(o.instructions || 'Go to ' + o.venue + ' and give your name or code.') + (where ? '<br>' + esc(where) : '') + '</p>' +
        '<div class="duo">' + (where ? '<a href="https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(o.venue + ', ' + where) + '" target="_blank" rel="noopener">Directions</a>' : '') + (o.venue_phone ? '<a href="tel:' + esc(o.venue_phone.replace(/[^\d+]/g, '')) + '">Call</a>' : '') + '</div></div>' : '') +
      '<div class="box"><h2>Your order</h2>' + o.lines.map(function (l) { var x = l.options.concat(l.note ? ['“' + l.note + '”'] : []); return '<div class="li"><div><b>' + l.quantity + '× ' + esc(l.name) + '</b>' + (x.length ? '<p>' + esc(x.join(', ')) + '</p>' : '') + '</div><em>' + money(l.line_cents) + '</em></div>'; }).join('') +
      '<div class="sum"><p><span>Subtotal</span><span>' + money(o.subtotal_cents) + '</span></p><p><span>Tax</span><span>' + money(o.tax_cents) + '</span></p><div class="tot"><span>' + (LIVE.indexOf(o.status) >= 0 ? 'To pay at pickup' : 'Total') + '</span><span>' + money(o.total_cents) + '</span></div></div></div>' +
      (o.status === 'sent' ? '<button class="cta q" data-cancel>Cancel order</button>' : LIVE.indexOf(o.status) < 0 ? '<a class="cta" style="text-decoration:none" href="/bargrub/' + o.venue_id + (o.status === 'picked_up' ? '?again=' + o.id : '') + '">Order again</a>' : '<p class="sub" style="text-align:center">Need to change something? Call ' + esc(o.venue) + '.</p>') + '</div>' + POWERED;
  }
  var mmss = function (s) { return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); };
  function paint() {
    var act = document.activeElement, inQ = act && act.id === 'q' ? act.selectionStart : null, y = window.scrollY, c1 = document.querySelector('.cats'), cx = c1 ? c1.scrollLeft : 0;
    if (view === 'home') { if (!places) return; app.innerHTML = homeHtml(); }
    else if (view === 'venue') { if (!info) return; app.innerHTML = venueHtml(); }
    else { var o = orders.filter(function (x) { return x.id === oid; })[0]; if (!o) return; document.title = TXT[o.status][2] + ' · BarGrub'; app.innerHTML = orderHtml(o); }
    var c2 = document.querySelector('.cats'); if (c2) c2.scrollLeft = cx;
    if (inQ !== null) { var qe = document.getElementById('q'); if (qe) { qe.focus({ preventScroll: true }); try { qe.setSelectionRange(inQ, inQ); } catch (e) { /* some browsers */ } } }
    window.scrollTo(0, y);
  }

  // ---------------------------------------------------------------- sheets
  function closeSheet() { sheet = null; sheetEl.innerHTML = ''; document.body.style.overflow = ''; }
  function openSheet(s) { sheet = s; document.body.style.overflow = 'hidden'; paintSheet(true); }
  function paintSheet(first) {
    var body = sheetEl.querySelector('.body'), y = body ? body.scrollTop : 0;
    if (!sheet) return;
    sheetEl.innerHTML = '<div class="scrim" data-close><div class="sh" role="dialog" aria-modal="true"' + (first ? '' : ' style="animation:none"') + '>' + (sheet.kind === 'item' ? itemSheet() : cartSheet()) + '</div></div>';
    var b2 = sheetEl.querySelector('.body'); if (b2) b2.scrollTop = y;
    if (first) { var x = sheetEl.querySelector('.x'); if (x) x.focus({ preventScroll: true }); }
  }
  function itemSheet() {
    var i = itemOf(sheet.id), img = safeUrl(i.image_url), miss = missing(i, sheet.opts);
    return '<div class="body">' + (img ? '<img class="hero" src="' + esc(img) + '" alt="">' : '') + '<div class="shh"><div><h1>' + esc(i.name) + '</h1>' + (i.description ? '<p class="sub" style="margin-top:6px">' + esc(i.description) + '</p>' : '') +
      (i.allergens && i.allergens.length ? '<p class="sub" style="margin-top:6px">Contains: ' + esc(i.allergens.join(', ').replace(/_/g, ' ')) + '</p>' : '') + '</div><button class="x" data-x aria-label="Close">×</button></div>' +
      i.groups.map(function (g) {
        var rule = g.max === 1 ? 'Pick 1' : g.min > 0 ? 'Pick at least ' + g.min : g.max > 1 ? 'Up to ' + g.max : 'Optional', done = g.min > 0 && miss.indexOf(g) < 0;
        return '<div class="grp' + (sheet.tried && miss.indexOf(g) >= 0 ? ' miss' : '') + '"><h3>' + esc(g.name) + '<small>' + rule + '</small>' + (g.min > 0 ? '<em class="' + (done ? 'ok' : '') + '">' + (done ? 'Done' : 'Required') + '</em>' : '') + '</h3>' + g.options.map(function (o) {
          var on = sheet.opts.indexOf(o.id) >= 0;
          return '<button class="op' + (g.max === 1 ? ' r' : '') + (on ? ' on' : '') + '" aria-pressed="' + on + '" data-opt="' + esc(o.id) + '" data-g="' + esc(g.id) + '"' + (o.available ? '' : ' disabled') + '><i></i><span>' + esc(o.name) + (o.available ? '' : ' (sold out)') + '</span>' + (o.price_cents ? '<em>+' + money(o.price_cents) + '</em>' : '') + '</button>';
        }).join('') + '</div>';
      }).join('') + ('<div class="f"><label for="inote">Special request <small>(optional)</small></label><input id="inote" maxlength="200" placeholder="No onions, sauce on the side…" value="' + esc(sheet.note) + '"></div>') + '</div>' +
      '<div class="ft"><div class="qty"><button data-q="-1" aria-label="One less">−</button><b>' + sheet.q + '</b><button data-q="1" aria-label="One more">+</button></div><button class="cta sp" data-add><span>Add</span><span>' + money((unit(i) + optCents(i, sheet.opts)) * sheet.q) + '</span></button></div>';
  }
  function cartSheet() {
    var live = info.venue.is_demo ? null : liveOrder(), tz = info.venue.timezone, tax = taxCents(), open = info.state === 'open', ready = me.name.trim() && me.phone.replace(/\D/g, '').length >= 10 && !sheet.edit;
    var more = info.items.filter(function (i) { return !i.sold_out && !i.groups.length && unit(i) > 0 && unit(i) <= 1200 && !cart.some(function (l) { return l.id === i.id; }); }).slice(0, 6);
    return '<div class="body"><div class="shh"><div><h1>Your order</h1><p class="sub">Pick up at ' + esc(info.venue.name) + '</p></div><button class="x" data-x aria-label="Close">×</button></div><div>' +
      cart.map(function (l, n) { var i = itemOf(l.id), o = optNames(i, l.opts); if (l.note) o.push('“' + l.note + '”'); return '<div class="li"><div><b>' + esc(i.name) + '</b>' + (o.length ? '<p>' + esc(o.join(', ')) + '</p>' : '') + '<p>' + money(lineCents(l)) + '</p></div><div class="qty s"><button data-lq="' + n + ',-1" aria-label="One less ' + esc(i.name) + '">−</button><b>' + l.q + '</b><button data-lq="' + n + ',1" aria-label="One more ' + esc(i.name) + '">+</button></div></div>'; }).join('') + '</div>' +
      (more.length ? '<div><h3 class="mh">Add a little more</h3><div class="more">' + more.map(function (i) { return '<button data-more="' + esc(i.id) + '" aria-label="Add ' + esc(i.name) + '">' + pic(i.image_url, 'dish', I.fork) + '<b>' + esc(i.name) + '</b><span>' + money(unit(i)) + '</span></button>'; }).join('') + '</div></div>' : '') +
      '<div class="f"><label for="slot">When?</label><div class="seg"><button data-asap class="' + (sheet.later ? '' : 'on') + '" aria-pressed="' + !sheet.later + '">As soon as possible</button><button data-later class="' + (sheet.later ? 'on' : '') + '" aria-pressed="' + !!sheet.later + '"' + (info.slots.length ? '' : ' disabled') + '>Pick a time</button></div>' +
        (sheet.later ? '<select id="slot" aria-label="Pickup time">' + info.slots.map(function (t) { return '<option value="' + esc(t) + '"' + (t === me.slot ? ' selected' : '') + '>Today at ' + time(t, tz) + '</option>'; }).join('') + '</select>' : '') + '</div>' +
      (user ? (ready ? '<div class="who"><div><b>' + esc(me.name) + '</b><p class="sub">' + esc(me.phone) + '</p></div><button class="lk" data-edit>Change</button></div>' : '<div class="f"><label for="cname">Name for the order</label><input id="cname" maxlength="30" autocomplete="given-name" value="' + esc(me.name) + '"></div>' +
        '<div class="f"><label for="cphone">Mobile number <small>(so they can text or call you)</small></label><input id="cphone" type="tel" inputmode="tel" maxlength="20" autocomplete="tel" placeholder="416 555 0199" value="' + esc(me.phone) + '"></div>') +
        '<div class="f"><label for="call">Any allergies? <small>(the kitchen sees this)</small></label><input id="call" maxlength="120" placeholder="Peanuts, shellfish…" value="' + esc(me.allergy) + '"></div>' +
        '<div class="f"><label for="cnote">Note <small>(optional)</small></label><input id="cnote" maxlength="200" placeholder="I\'ll park out front" value="' + esc(me.note) + '"></div>' : '') +
      '<div class="sum"><p><span>Subtotal</span><span>' + money(cartCents()) + '</span></p>' + (tax ? '<p><span>Tax</span><span>' + money(tax) + '</span></p>' : '') + '<div class="tot"><span>To pay at pickup</span><span>' + money(cartCents() + tax) + '</span></div></div>' +
      '<p class="err" id="cerr" role="alert">' + esc(sheet.err || '') + '</p></div>' +
      (live ? '<div class="ft col"><p class="sub">Not sent yet. You already have an order being made, and it\'s one at a time. This one is saved until you pick that up.</p><a class="cta" style="text-decoration:none" href="/bargrub/order/' + live.id + '">See my order</a></div>'
        : user ? '<div class="ft col">' + (open ? '' : '<p class="sub">' + esc(shut(info).why) + '</p>') + '<button class="cta' + (open ? ' sp' : '') + '" data-send' + (sending || !open ? ' disabled' : '') + '>' + (!open ? esc(shut(info).btn) : sending ? '<span>Sending…</span>' : '<span>Place order</span><span>' + money(cartCents() + tax) + '</span>') + '</button></div>'
        : '<div class="ft col"><button class="cta" data-signin>Sign in to order</button><button class="lk" data-signup>New here? Join free</button></div>');
  }
  function keep() { // typed text survives a repaint
    var g = function (id) { var e = document.getElementById(id); return e ? e.value : null; }, v;
    if ((v = g('inote')) !== null && sheet) sheet.note = v;
    if ((v = g('cname')) !== null) me.name = v; if ((v = g('cphone')) !== null) me.phone = v; if ((v = g('call')) !== null) me.allergy = v; if ((v = g('cnote')) !== null) me.note = v; if ((v = g('slot')) !== null) me.slot = v;
  }

  // ---------------------------------------------------------------- actions
  function signIn(mode) { if (vid) { setCart(); if (cart.length) save('bc_bg_resume', vid); } save('bc_return_to', { path: view === 'venue' ? '/bargrub/' + vid : '/bargrub', at: Date.now() }); location.href = '/app?mode=' + mode; }
  function send() {
    keep();
    if (!me.name.trim() || me.phone.replace(/\D/g, '').length < 10) sheet.edit = true;
    if (!me.name.trim()) { sheet.err = 'Add a name for the order.'; paintSheet(); document.getElementById('cname').focus(); return; }
    if (me.phone.replace(/\D/g, '').length < 10) { sheet.err = 'Add your mobile number, so they can reach you.'; paintSheet(); document.getElementById('cphone').focus(); return; }
    sending = true; sheet.err = ''; pendingKey = pendingKey || uuid(); setCart(); paintSheet();
    rpc('bargrub_place', { p_venue: vid, p_key: pendingKey, p_name: me.name.trim(), p_phone: me.phone.trim(), p_pickup_at: sheet.later ? me.slot || info.slots[0] : null, p_note: me.note.trim() || null, p_allergy: me.allergy.trim() || null, p_channel: 'web',
      p_lines: cart.map(function (l) { return { item_id: l.id, quantity: l.q, options: sendOpts(itemOf(l.id), l.opts), note: l.note || null }; }) })
      .then(function (o) { cart = []; pendingKey = null; setCart(); save('bc_bg_name', me.name.trim()); save('bc_bg_phone', me.phone.trim()); location.href = '/bargrub/order/' + o.id; })
      .catch(function (e) { sending = false; if (!e.net) { pendingKey = null; setCart(); } if (sheet) { sheet.err = e.message; paintSheet(); var b = sheetEl.querySelector('.body'); if (b) b.scrollTop = b.scrollHeight; } if (!e.net) { loadInfo().catch(function () {}); loadOrders().catch(function () {}); } });
  }
  document.addEventListener('click', function (e) {
    var t = e.target.closest('button,[data-close]'); if (!t) return;
    var d = t.dataset;
    if (d.lookBtn !== undefined) { root.dataset.look = isLight() ? 'dark' : 'light'; save('bc_t_look', root.dataset.look); tint(); if (app.querySelector('.look')) { if ((view === 'home' && places) || (view === 'venue' && info) || (view === 'order' && orders.length)) paint(); } return; }
    if (d.close !== undefined) { if (e.target === t && !sending) { keep(); closeSheet(); } return; }
    if (d.x !== undefined) { if (!sending) { keep(); closeSheet(); } return; }
    if (d.signin !== undefined) { keep(); signIn('signin'); return; }
    if (d.signup !== undefined) { keep(); signIn('signup'); return; }
    if (d.near !== undefined) {
      if (!navigator.geolocation) { toast('Your browser can\'t share your location'); return; }
      t.disabled = true;
      navigator.geolocation.getCurrentPosition(function (p) { pos = { lat: p.coords.latitude, lng: p.coords.longitude }; loadPlaces().catch(function (x) { toast(x.message); }); }, function () { t.disabled = false; toast('Location is off. You can still pick a place below.'); }, { timeout: 10000, maximumAge: 300000 });
      return;
    }
    if (d.cancel !== undefined) {
      if (!window.confirm('Cancel this order?')) return;
      t.disabled = true; rpc('bargrub_cancel', { p_id: oid }).then(function () { return loadOrders(); }).catch(function (x) { toast(x.message); loadOrders().catch(function () {}); t.disabled = false; });
      return;
    }
    if (d.open !== undefined) { onlyOpen = !onlyOpen; paint(); return; }
    if (d.all !== undefined) { onlyOpen = false; q = ''; paint(); return; }
    if (d.plus && !itemOf(d.plus).groups.length) { if (putIn({ id: d.plus, q: 1, opts: [], note: '' })) { paint(); said('Added to your order'); } return; }
    if (d.item || d.plus) { var i = itemOf(d.item || d.plus); openSheet({ kind: 'item', id: i.id, q: 1, opts: defaults(i), note: '' }); return; }
    if (d.cat) { cat = d.cat; var s = document.getElementById('c-' + cat); document.querySelectorAll('.cat').forEach(function (c) { c.classList.toggle('on', c.dataset.cat === cat); }); spy.hold = Date.now() + 700; if (s) s.scrollIntoView({ behavior: 'smooth' }); return; }
    if (d.cart !== undefined) { openSheet({ kind: 'cart', later: !!me.slot }); return; }
    if (!sheet || sending) return;
    keep();
    if (d.asap !== undefined) { sheet.later = false; me.slot = ''; pendingKey = null; paintSheet(); }
    else if (d.later !== undefined) { sheet.later = true; me.slot = me.slot || info.slots[0]; pendingKey = null; paintSheet(); }
    else if (d.opt) {
      var g = itemOf(sheet.id).groups.filter(function (x) { return x.id === d.g; })[0], has = sheet.opts.indexOf(d.opt) >= 0, ids = g.options.map(function (o) { return o.id; });
      if (g.max === 1) { if (has && g.min > 0) return; sheet.opts = sheet.opts.filter(function (o) { return ids.indexOf(o) < 0; }); if (!has) sheet.opts.push(d.opt); }
      else if (has) sheet.opts = sheet.opts.filter(function (o) { return o !== d.opt; });
      else if (g.max > 0 && sheet.opts.filter(function (o) { return ids.indexOf(o) >= 0; }).length >= g.max) { toast('Up to ' + g.max + ' here'); return; }
      else sheet.opts.push(d.opt);
      paintSheet();
    } else if (d.q) { sheet.q = Math.max(1, Math.min(20, sheet.q + Number(d.q))); paintSheet(); }
    else if (d.add !== undefined) {
      var it = itemOf(sheet.id), ms = missing(it, sheet.opts);
      if (ms.length) { sheet.tried = true; paintSheet(); var el = sheetEl.querySelector('.grp.miss'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); toast('Choose ' + ms[0].name.toLowerCase()); return; }
      if (!putIn({ id: sheet.id, q: sheet.q, opts: sheet.opts, note: sheet.note.trim() })) return;
      closeSheet(); paint(); said('Added to your order');
    } else if (d.edit !== undefined) { sheet.edit = true; paintSheet(); var cn = document.getElementById('cname'); if (cn) cn.focus(); }
    else if (d.more) { if (putIn({ id: d.more, q: 1, opts: [], note: '' })) { paint(); paintSheet(); } }
    else if (d.lq) {
      var p = d.lq.split(','), l = cart[p[0]]; l.q = Math.min(20, l.q + Number(p[1])); if (l.q < 1) cart.splice(p[0], 1);
      pendingKey = null; setCart(); paint(); if (cart.length) paintSheet(); else closeSheet();
    } else if (d.send !== undefined) send();
  });
  document.addEventListener('input', function (e) { if (e.target.id === 'q') { q = e.target.value; document.getElementById('plist').innerHTML = placesHtml(); } });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && sheet && !sending) { keep(); closeSheet(); } });
  function spy() {
    if (view !== 'venue' || Date.now() < (spy.hold || 0)) return;
    var all = document.querySelectorAll('section'), now = all[0] ? all[0].id.slice(2) : null; all.forEach(function (s) { if (s.getBoundingClientRect().top < 90) now = s.id.slice(2); });
    if (now && now !== cat) { cat = now; document.querySelectorAll('.cat').forEach(function (c) { var on = c.dataset.cat === cat; c.classList.toggle('on', on); if (on) c.parentNode.scrollTo({ left: c.offsetLeft - 60, behavior: 'smooth' }); }); }
  }
  window.addEventListener('scroll', spy, { passive: true });
  document.addEventListener('error', function (e) { // a picture that won't load
    var g = e.target; if (!g || g.tagName !== 'IMG' || !(app.contains(g) || sheetEl.contains(g))) return;
    var box = g.closest('.cv,.dish'); if (box) { box.innerHTML = I.fork; return; } if (g.dataset.i) { var d = document.createElement('div'); d.className = g.className; d.textContent = g.dataset.i; g.replaceWith(d); }
  }, true);

  // ---------------------------------------------------------------- loading and keeping up to date
  function loadPlaces() { return rpc('bargrub_places', { p_lat: pos && pos.lat, p_lng: pos && pos.lng }).then(function (d) { places = d || []; paint(); }); }
  function loadInfo() {
    return rpc('bargrub_menu', { p_venue: vid }).then(function (d) {
      if (!d) { info = null; closeSheet(); message('Not on BarGrub right now', 'This place isn\'t taking orders ahead. See who is.', '<a class="cta" style="max-width:240px;text-decoration:none" href="/bargrub">See places</a>' + (user ? '' : '<button class="lk" data-signin>On this team? Sign in</button>')); return; }
      var strip = function (x) { return x && JSON.stringify(Object.assign({}, x, { local: '' })); }, changed = strip(d) !== strip(info); info = d; document.title = d.venue.name + ' · BarGrub';
      if (!changed) return;
      dropGone(); paint();
      if (sheet && !sending) { keep(); var i = sheet.kind === 'item' && itemOf(sheet.id); if (sheet.kind === 'item' ? !i || i.sold_out : !cart.length) closeSheet(); else if (['INPUT', 'SELECT'].indexOf(document.activeElement.tagName) < 0) paintSheet(); }
    });
  }
  function loadOrders() {
    if (!user) { orders = []; return Promise.resolve(); }
    return rpc('bargrub_my_orders', view === 'order' ? { p_ids: [oid] } : {}).then(function (d) {
      var was = {}; orders.forEach(function (o) { was[o.id] = o.status; });
      var changed = JSON.stringify(d) !== JSON.stringify(orders); orders = d || [];
      orders.forEach(function (o) { if (was[o.id] && was[o.id] !== o.status) { toast((TXT[o.status] || TXT.sent)[2]); if (navigator.vibrate) navigator.vibrate(200); } });
      if (view === 'order' && !orders.length) { message('Order not found', 'Sign in with the account you ordered with.', '<a class="cta" style="max-width:240px;text-decoration:none" href="/bargrub">See places</a>'); return; }
      if (changed) paint();
    });
  }
  function loadMe() {
    if (!user || meFilled) return Promise.resolve();
    return rpc('bargrub_me').then(function (d) { meFilled = true; if (d) { me.name = me.name || d.name || ''; me.phone = me.phone || d.phone || ''; } }).catch(function () {});
  }
  var secs = 0;
  setInterval(function () {
    secs++;
    var el = document.getElementById('left'), o = view === 'order' ? orders[0] : null;
    if (el && o) el.textContent = mmss(Math.max(0, Math.round((new Date(o.answer_by) - Date.now()) / 1000)));
    if (document.visibilityState !== 'visible') return;
    var live = !!liveOrder();
    if (live && secs % (o && o.status === 'sent' ? 5 : 12) === 0) loadOrders().catch(function () {});
    if (view === 'venue' && info && secs % 45 === 0) loadInfo().catch(function () {});
    if (view === 'home' && places && secs % 60 === 0) loadPlaces().catch(function () {});
  }, 1000);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState !== 'visible') return; loadOrders().catch(function () {}); if (view === 'venue' && info) loadInfo().catch(function () {}); });
  function start() {
    app.innerHTML = '<div class="center"><div class="spin"></div></div>';
    sb.auth.getSession().then(function (r) {
      user = r.data && r.data.session ? r.data.session.user : null;
      if (view === 'order' && !user) { message('Sign in to follow your order', 'Use the account you ordered with.', '<button class="cta" style="max-width:240px" data-signin>Sign in</button>'); return; }
      return Promise.all([view === 'home' ? loadPlaces() : view === 'venue' ? loadInfo() : null, loadOrders(), loadMe()]).then(function () {
        if (view === 'venue' && info && redo && user) { // "Order again"
          var id = redo; redo = null; history.replaceState(null, '', '/bargrub/' + vid);
          rpc('bargrub_my_orders', { p_ids: [id] }).then(function (d) { if (d && d[0]) orderAgain(d[0]); }).catch(function (e) { toast(e.message); });
        } else if (view === 'venue' && info && cart.length && ((user && read('bc_bg_resume', null) === vid) || /[?&]cart=1/.test(location.search))) { history.replaceState(null, '', '/bargrub/' + vid); openSheet({ kind: 'cart' }); } // back from signing in, or "Finish your order"
        try { localStorage.removeItem('bc_bg_resume'); } catch (e) { /* private mode */ }
      });
    }).catch(function (e) { message('Can\'t load BarGrub', esc((e && e.message) || 'Please try again.'), '<button class="cta q" style="max-width:220px" id="again">Try again</button>'); document.getElementById('again').onclick = start; });
  }
  if (view === 'home' && path !== '/bargrub') { location.replace('/bargrub'); return; }
  start();
})();
