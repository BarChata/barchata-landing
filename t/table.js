/* barchata.com/t/<code>: order from your phone at the table (Dec 22, 2026, Register #3).
 * The code is on the table's QR card. No app or account. The menu, prices, options and sold-out items come from the
 * business's register (qr_table_info); the server works out every price again when the order is sent (qr_order_place).
 * This phone makes a random key per order: a double tap can't order twice, and only this phone can follow it (qr_status).
 * Staff accept the order on the register. Paying: with staff, or by phone where "Pay your part" is on (pay.js, Dec 26). */
(function () {
  var cfg = window.BC_CONFIG || {};
  var app = document.getElementById('app'), sheetEl = document.getElementById('sheet');
  var m = location.pathname.match(/^\/t\/([A-Za-z0-9]{8})\/?$/);
  var code = m ? m[1].toUpperCase() : null;
  var info = null, orders = [], sheet = null, cat = null, sending = false;
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var money = function (c) { return '$' + ((c || 0) / 100).toFixed(2); };
  var read = function (k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  var save = function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } };
  var K_CART = 'bc_t_cart_' + code, K_KEYS = 'bc_t_keys_' + code;
  var saved = read(K_CART, null);
  var cart = saved && Date.now() - saved.at < 3 * 3600e3 ? saved.lines : [];
  var keys = read(K_KEYS, []).filter(function (k) { return Date.now() - k.at < 12 * 3600e3; });
  var me = { name: read('bc_t_name', ''), allergy: '' };
  // this phone's own bill at this table: a random secret, so nobody else can add to it
  var K_OWN = 'bc_t_own_' + code, own = read(K_OWN, null);
  if (!own || Date.now() - own.at > 12 * 3600e3) own = { id: uuid(), on: false, at: Date.now() };
  var pendingKey = null; // kept until the server answers, so "Try again" after a dropped connection is the same order
  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    var b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    var h = Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }
  function rpc(name, args) {
    return fetch(cfg.url + '/rest/v1/rpc/' + name, { method: 'POST', headers: { apikey: cfg.anonKey, Authorization: 'Bearer ' + cfg.anonKey, 'Content-Type': 'application/json' }, body: JSON.stringify(args) })
      .catch(function () { throw { net: true, message: 'No connection. Check your internet and try again.' }; })
      .then(function (r) { return r.json().catch(function () { return null; }).then(function (d) { if (!r.ok) throw { message: r.status < 500 && d && d.code === 'P0001' ? d.message : 'Something went wrong. Try again, or ask your server.' }; return d; }); });
  }
  function toast(t) { var e = document.getElementById('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(function () { e.classList.remove('on'); }, 3000); }
  var BELL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>';
  var BILL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>';
  // dark / light: starts light, dark once the guest picks it here
  var root = document.documentElement, mq = window.matchMedia ? matchMedia('(prefers-color-scheme: light)') : null;
  var isLight = function () { return root.dataset.look ? root.dataset.look === 'light' : !!(mq && mq.matches); };
  function setLook(l) { root.dataset.look = l; save('bc_t_look2', l); tint(); }
  function tint() { document.querySelectorAll('meta[name="theme-color"]').forEach(function (x) { x.content = isLight() ? '#F2F2F7' : '#0A0A0E'; }); }
  var L0 = read('bc_t_look2', null); root.dataset.look = L0 === 'dark' ? 'dark' : 'light'; tint();
  function lookBtn() { return '<button class="look" data-look-btn aria-label="' + (isLight() ? 'Dark screen' : 'Light screen') + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (isLight() ? '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>' : '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>') + '</svg></button>'; }
  if (mq && mq.addEventListener) mq.addEventListener('change', function () { if (info) paint(); });
  var POWERED = '<a class="pw" href="https://barchata.com"><img src="/assets/barchata-icon.png" alt="">Powered by BarChata</a>';
  var safeUrl = function (u) { return /^https:\/\//.test(u || '') ? u : null; };

  // ---------------------------------------------------------------- menu maths (the server has the final say)
  var itemOf = function (id) { return info.items.filter(function (i) { return i.id === id; })[0]; };
  var unit = function (i) { return i.now_cents != null ? i.now_cents : i.price_cents; };
  function optCents(i, picked) { var t = 0; i.groups.forEach(function (g) { g.options.forEach(function (o) { if (picked.indexOf(o.id) >= 0) t += o.price_cents; }); }); return t; }
  var lineCents = function (l) { var i = itemOf(l.id); return i ? (unit(i) + optCents(i, l.opts)) * l.q : 0; };
  var cartCents = function () { return cart.reduce(function (a, l) { return a + lineCents(l); }, 0); };
  var cartCount = function () { return cart.reduce(function (a, l) { return a + l.q; }, 0); };
  function optNames(i, picked) { var n = []; i.groups.forEach(function (g) { g.options.forEach(function (o) { if (picked.indexOf(o.id) >= 0) { if (!o.is_default) n.push(o.name); } else if (o.is_default && o.available && !(g.max === 1 && g.options.some(function (x) { return picked.indexOf(x.id) >= 0; }))) n.push('No ' + o.name); }); }); return n; }
  // included choices the guest took off are sent as "no"
  function sendOpts(i, picked) {
    var out = [];
    i.groups.forEach(function (g) {
      var any = g.options.some(function (o) { return picked.indexOf(o.id) >= 0; });
      g.options.forEach(function (o) {
        if (picked.indexOf(o.id) >= 0) out.push({ id: o.id });
        else if (o.is_default && o.available && !(g.max === 1 && any)) out.push({ id: o.id, pre: 'no' });
      });
    });
    return out;
  }
  var missing = function (i, picked) { return i.groups.filter(function (g) { return g.options.filter(function (o) { return picked.indexOf(o.id) >= 0; }).length < g.min; }); };
  function setCart() { save(K_CART, { at: Date.now(), lines: cart }); }
  function dropGone() { // items taken off the menu, sold out, or whose options changed since they were added
    var n = cart.length;
    cart = cart.filter(function (l) { var i = itemOf(l.id); if (!i || i.sold_out) return false; var ok = []; i.groups.forEach(function (g) { g.options.forEach(function (o) { if (o.available) ok.push(o.id); }); }); return l.opts.every(function (o) { return ok.indexOf(o) >= 0; }) && !missing(i, l.opts).length; });
    if (cart.length < n) { setCart(); toast('Something in your order is no longer available'); }
  }

  // ---------------------------------------------------------------- page
  var ST = { waiting: ['Waiting for staff to accept', '', 1], accepted: ['Accepted', 'ok', 2], making: ['Being made', 'ok', 3], ready: ['Ready, coming to you', 'ok', 4], declined: ['Not accepted', 'bad', 0], expired: ['No answer. Please ask your server', 'bad', 0] };
  function orderHtml(o) {
    var s = ST[o.status] || ST.waiting, bars = '';
    for (var i = 1; i <= 4; i++) bars += '<i' + (i <= s[2] ? ' class="on"' : '') + '></i>';
    return '<div class="ord"><div class="st ' + s[1] + '"><i class="dot"></i>' + s[0] + '<span>' + money(o.subtotal_cents) + '</span></div>' +
      (s[2] ? '<div class="bar" aria-hidden="true">' + bars + '</div>' : '') +
      (o.status === 'declined' ? '<p class="sub">' + esc(o.reason || 'Please talk to your server.') + '</p>' : '') +
      '<p class="sub">' + o.lines.map(function (l) { return l.quantity + '× ' + esc(l.name) + (l.options.length ? ' (' + esc(l.options.join(', ')) + ')' : ''); }).join(' · ') + '</p></div>';
  }
  var payer = null;
  function avatar() { var v = info.venue, url = safeUrl(v.avatar_url), c = esc((v.name || '?').charAt(0)); return url ? '<img class="av" src="' + esc(url) + '" alt="" data-i="' + c + '">' : '<div class="av" aria-hidden="true">' + c + '</div>'; }
  function called(kind) { return orders.some(function (o) { return o.kind === kind && o.status === 'waiting'; }); }
  function paint() {
    var v = info.venue, url = safeUrl(v.avatar_url), y = window.scrollY, catsEl = document.querySelector('.cats'), cx = catsEl ? catsEl.scrollLeft : 0;
    var mine = orders.filter(function (o) { return o.kind === 'order'; });
    var groups = info.categories.map(function (c) { return { id: c.id, name: c.name, items: info.items.filter(function (i) { return i.category_id === c.id; }) }; });
    var loose = info.items.filter(function (i) { return !info.categories.some(function (c) { return c.id === i.category_id; }); });
    if (loose.length) groups.push({ id: 'more', name: groups.length ? 'More' : 'Menu', items: loose });
    groups = groups.filter(function (g) { return g.items.length; });
    if (!cat && groups[0]) cat = groups[0].id;
    app.innerHTML = '<div class="hd">' + (url ? '<img class="av" src="' + esc(url) + '" alt="" data-i="' + esc((v.name || '?').charAt(0)) + '">' : '<div class="av" aria-hidden="true">' + esc((v.name || '?').charAt(0)) + '</div>') +
      '<div><h1>' + esc(v.name) + '</h1><p class="sub">' + (info.open ? 'Order here, we bring it to you' : 'Menu') + '</p></div>' + lookBtn() + '<div class="tbl">Table<b>' + esc(info.table) + '</b></div></div>' +
      (info.calls ? '<div class="acts">' + [['server', BELL, 'Call server', 'Server is coming'], ['bill', BILL, 'Bill please', 'Bill is coming']].map(function (a) { var on = called(a[0]); return '<button class="act' + (on ? ' on' : '') + '" data-call="' + a[0] + '"' + (on ? ' disabled' : '') + '>' + a[1] + (on ? 'Staff told' : a[2]) + '</button>'; }).join('') + '</div>' : '') +
      (info.pay && window.BCPay ? '<button class="paybtn" data-paybill>' + BILL + '<span><b>See the bill and pay your part</b><small>Your items, an even split, or everything</small></span></button>' : '') +
      (!info.open ? '<div class="note"><b>Phone ordering is off right now.</b> Have a look at the menu and order with your server.</div>' : '') +
      (info.note ? '<div class="note">' + esc(info.note) + '</div>' : '') +
      (mine.length ? '<div class="mine"><h2>Your orders</h2>' + mine.map(orderHtml).join('') + '</div>' : '') +
      (groups.length > 1 ? '<nav class="cats" aria-label="Menu sections">' + groups.map(function (g) { return '<button class="cat' + (g.id === cat ? ' on' : '') + '" data-cat="' + esc(g.id) + '">' + esc(g.name) + '</button>'; }).join('') + '</nav>' : '') +
      (groups.length ? groups.map(function (g) {
        return '<section id="c-' + esc(g.id) + '"><h2>' + esc(g.name) + '</h2>' + g.items.map(function (i) {
          var n = cart.reduce(function (a, l) { return a + (l.id === i.id ? l.q : 0); }, 0), img = safeUrl(i.image_url), deal = i.now_cents != null && i.now_cents < i.price_cents;
          return '<button class="it" data-item="' + esc(i.id) + '"' + (i.sold_out ? ' disabled' : '') + '>' + (img ? '<img src="' + esc(img) + '" alt="" loading="lazy">' : '') +
            '<div><b>' + esc(i.name) + '</b>' + (i.description ? '<p>' + esc(i.description) + '</p>' : '') + '<div class="pr">' + (i.sold_out ? 'Sold out' : money(unit(i)) + (deal ? '<s>' + money(i.price_cents) + '</s><em>Special</em>' : '')) + '</div></div>' +
            (info.open && !i.sold_out ? '<span class="plus' + (n ? ' has' : '') + '" aria-hidden="true">' + (n || '+') + '</span>' : '') + '</button>';
        }).join('') + '</section>';
      }).join('') : '<div class="note">The menu isn\'t online yet. Please ask your server.</div>') + POWERED +
      (info.open && cart.length ? '<div class="cartbar"><button class="cta sp" data-cart><span>View order · ' + cartCount() + '</span><span>' + money(cartCents()) + '</span></button></div>' : '');
    var c2 = document.querySelector('.cats'); if (c2) c2.scrollLeft = cx;
    window.scrollTo(0, y);
  }
  function message(h, p) { app.innerHTML = '<div class="center"><h1>' + h + '</h1><p class="sub">' + p + '</p>' + POWERED + '</div>'; }

  // ---------------------------------------------------------------- sheets
  function closeSheet() { sheet = null; sheetEl.innerHTML = ''; document.body.style.overflow = ''; }
  function openSheet(s) { sheet = s; document.body.style.overflow = 'hidden'; paintSheet(true); }
  function paintSheet(first) {
    var body = sheetEl.querySelector('.body'), y = body ? body.scrollTop : 0;
    if (!sheet) return;
    var html = sheet.kind === 'item' ? itemSheet() : cartSheet();
    sheetEl.innerHTML = '<div class="scrim" data-close><div class="sh" role="dialog" aria-modal="true"' + (first ? '' : ' style="animation:none"') + '>' + html + '</div></div>';
    var b2 = sheetEl.querySelector('.body'); if (b2) b2.scrollTop = y;
    if (first) { var x = sheetEl.querySelector('.x'); if (x) x.focus({ preventScroll: true }); }
  }
  function itemSheet() {
    var i = itemOf(sheet.id), img = safeUrl(i.image_url), miss = missing(i, sheet.opts);
    return '<div class="body">' + (img ? '<img class="hero" src="' + esc(img) + '" alt="">' : '') +
      '<div class="shh"><div><h1>' + esc(i.name) + '</h1>' + (i.description ? '<p class="sub" style="margin-top:6px">' + esc(i.description) + '</p>' : '') +
      (i.allergens && i.allergens.length ? '<p class="sub" style="margin-top:6px">Contains: ' + esc(i.allergens.join(', ').replace(/_/g, ' ')) + '</p>' : '') + '</div><button class="x" data-x aria-label="Close">×</button></div>' +
      i.groups.map(function (g) {
        var rule = g.min > 0 ? (g.max === 1 ? 'Pick 1' : 'Pick at least ' + g.min) : g.max > 1 ? 'Up to ' + g.max : 'Optional';
        return '<div class="grp' + (sheet.tried && miss.indexOf(g) >= 0 ? ' miss' : '') + '"><h3>' + esc(g.name) + '<small>' + rule + '</small></h3>' + g.options.map(function (o) {
          var on = sheet.opts.indexOf(o.id) >= 0;
          return '<button class="op' + (g.max === 1 ? ' r' : '') + (on ? ' on' : '') + '" aria-pressed="' + on + '" data-opt="' + esc(o.id) + '" data-g="' + esc(g.id) + '"' + (o.available ? '' : ' disabled') + '><i></i><span>' + esc(o.name) + (o.available ? '' : ' (sold out)') + '</span>' + (o.price_cents ? '<em>+' + money(o.price_cents) + '</em>' : '') + '</button>';
        }).join('') + '</div>';
      }).join('') +
      (info.open ? '<div class="f"><label for="inote">Special request <small>(optional)</small></label><input id="inote" maxlength="200" placeholder="No onions, sauce on the side…" value="' + esc(sheet.note) + '"></div>' : '') + '</div>' +
      (info.open ? '<div class="ft"><div class="qty"><button data-q="-1" aria-label="One less">−</button><b>' + sheet.q + '</b><button data-q="1" aria-label="One more">+</button></div><button class="cta sp" data-add><span>Add</span><span>' + money((unit(i) + optCents(i, sheet.opts)) * sheet.q) + '</span></button></div>' : '');
  }
  function cartSheet() {
    return '<div class="body"><div class="shh"><div><h1>Your order</h1><p class="sub">Table ' + esc(info.table) + '</p></div><button class="x" data-x aria-label="Close">×</button></div><div>' +
      cart.map(function (l, n) { var i = itemOf(l.id), o = optNames(i, l.opts); if (l.note) o.push('“' + l.note + '”'); return '<div class="li"><div><b>' + esc(i.name) + '</b>' + (o.length ? '<p>' + esc(o.join(', ')) + '</p>' : '') + '<p>' + money(lineCents(l)) + '</p></div><div class="qty s"><button data-lq="' + n + ',-1" aria-label="One less ' + esc(i.name) + '">−</button><b>' + l.q + '</b><button data-lq="' + n + ',1" aria-label="One more ' + esc(i.name) + '">+</button></div></div>'; }).join('') + '</div>' +
      '<div class="f"><label for="cname">Your name <small>(so staff know who it\'s for)</small></label><input id="cname" maxlength="30" autocomplete="given-name" value="' + esc(me.name) + '"></div>' +
      '<div class="f"><label for="call">Any allergies? <small>(the kitchen sees this)</small></label><input id="call" maxlength="120" placeholder="Peanuts, shellfish…" value="' + esc(me.allergy) + '"></div>' +
      '<div class="own" role="radiogroup" aria-label="Which bill?"><h3>Which bill?</h3><div>' + [['0', 'The table’s bill', 'Everyone together'], ['1', 'My own bill', 'Only what you order']].map(function (o) {
        var on = own.on === (o[0] === '1'); return '<button role="radio" aria-checked="' + on + '" class="' + (on ? 'on' : '') + '" data-own="' + o[0] + '"><b>' + o[1] + '</b><small>' + o[2] + '</small></button>';
      }).join('') + '</div></div>' +
      '<div class="tot"><span>Subtotal</span><span>' + money(cartCents()) + '</span></div><p class="sub">Taxes and tip are on your bill. ' + (info.pay ? 'Pay on your phone or with your server.' : 'You pay your server.') + ' ID may be checked for alcohol.</p>' +
      '<p class="err" id="cerr" role="alert">' + esc(sheet.err || '') + '</p></div><div class="ft"><button class="cta" data-send' + (sending ? ' disabled' : '') + '>' + (sending ? 'Sending…' : 'Send order') + '</button></div>';
  }
  function keep() { // typed text survives a repaint
    var n = document.getElementById('inote'); if (n && sheet) sheet.note = n.value;
    var a = document.getElementById('cname'); if (a) me.name = a.value;
    var b = document.getElementById('call'); if (b) me.allergy = b.value;
  }

  // ---------------------------------------------------------------- actions
  function send() {
    keep(); sending = true; sheet.err = ''; paintSheet();
    pendingKey = pendingKey || uuid();
    var key = pendingKey;
    // remembered before sending: if the answer is lost, the order can still be followed
    if (!keys.some(function (k) { return k.key === key; })) { keys.push({ key: key, at: Date.now() }); save(K_KEYS, keys.slice(-30)); }
    rpc('qr_order_place', { p_code: code, p_key: key, p_name: me.name.trim() || null, p_allergy: me.allergy.trim() || null, p_own: own.on ? own.id : null,
      p_lines: cart.map(function (l) { return { item_id: l.id, quantity: l.q, options: sendOpts(itemOf(l.id), l.opts), note: l.note || null }; }) })
      .then(function () { sending = false; pendingKey = null; cart = []; setCart(); save('bc_t_name', me.name.trim()); closeSheet(); window.scrollTo(0, 0); toast('Order sent'); return loadStatus(); })
      .catch(function (e) { sending = false; if (!e.net) pendingKey = null; if (sheet) { sheet.err = e.message; paintSheet(); } if (!e.net) loadInfo(); });
  }
  function call(kind) {
    var key = uuid();
    rpc('qr_call', { p_code: code, p_key: key, p_kind: kind, p_name: me.name.trim() || null }).then(function (r) {
      if (r && !r.already) { keys.push({ key: key, at: Date.now() }); save(K_KEYS, keys.slice(-30)); }
      toast(r && r.already ? 'Your table already asked. Staff are on the way.' : kind === 'bill' ? 'Staff know you want the bill' : 'Staff know you need them');
      return loadStatus();
    }).catch(function (e) { toast(e.message); });
  }
  document.addEventListener('click', function (e) {
    var t = e.target.closest('button,[data-close]'); if (!t) return;
    var d = t.dataset;
    if (d.lookBtn !== undefined) { setLook(isLight() ? 'dark' : 'light'); paint(); return; }
    if (d.close !== undefined) { if (e.target === t && !sending) { keep(); closeSheet(); } return; }
    if (d.x !== undefined) { if (!sending) { keep(); closeSheet(); } return; }
    if (d.paybill !== undefined) { payer = payer || window.BCPay({ code: code, rpc: rpc, esc: esc, money: money, uuid: uuid, read: read, save: save, info: function () { return info; }, avatar: avatar, lookBtn: lookBtn, powered: POWERED, name: function () { return me.name.trim(); }, ordered: function () { return orders.some(function (o) { return o.kind === 'order' && o.status !== 'waiting' && o.status !== 'declined'; }); }, flip: function () { setLook(isLight() ? 'dark' : 'light'); paint(); } }); payer.open(); return; }
    if (d.item) { var i = itemOf(d.item), pre = []; i.groups.forEach(function (g) { g.options.forEach(function (o) { if (o.is_default && o.available) pre.push(o.id); }); }); openSheet({ kind: 'item', id: d.item, q: 1, opts: pre, note: '' }); return; }
    if (d.cat) { cat = d.cat; var s = document.getElementById('c-' + cat); document.querySelectorAll('.cat').forEach(function (c) { c.classList.toggle('on', c.dataset.cat === cat); }); spy.hold = Date.now() + 700; if (s) s.scrollIntoView({ behavior: 'smooth' }); return; }
    if (d.call) { t.disabled = true; call(d.call); return; }
    if (d.cart !== undefined) { openSheet({ kind: 'cart' }); return; }
    if (!sheet) return;
    keep();
    if (d.own) { if (!sending) { own.on = d.own === '1'; own.at = Date.now(); save(K_OWN, own); pendingKey = null; paintSheet(); } return; }
    if (d.opt) {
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
      var note = sheet.note.trim(), sig = sheet.opts.slice().sort().join(), same = cart.filter(function (l) { return l.id === sheet.id && l.note === note && l.opts.slice().sort().join() === sig; })[0];
      if (same) same.q = Math.min(20, same.q + sheet.q);
      else if (cart.length >= 30) { toast('Send this order first, then add more'); return; }
      else cart.push({ id: sheet.id, q: sheet.q, opts: sheet.opts, note: note });
      pendingKey = null; setCart(); closeSheet(); paint(); toast('Added');
    } else if (d.lq) {
      if (sending) return;
      var p = d.lq.split(','), l = cart[p[0]]; l.q = Math.min(20, l.q + Number(p[1])); if (l.q < 1) cart.splice(p[0], 1);
      pendingKey = null; setCart(); paint(); if (cart.length) paintSheet(); else closeSheet();
    } else if (d.send !== undefined && !sending) send();
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && sheet && !sending) { keep(); closeSheet(); } });
  function spy() {
    if (Date.now() < (spy.hold || 0)) return;
    var all = document.querySelectorAll('section'), now = all[0] ? all[0].id.slice(2) : null; all.forEach(function (s) { if (s.getBoundingClientRect().top < 90) now = s.id.slice(2); });
    if (now && now !== cat) { cat = now; document.querySelectorAll('.cat').forEach(function (c) { var on = c.dataset.cat === cat; c.classList.toggle('on', on); if (on) c.parentNode.scrollTo({ left: c.offsetLeft - 60, behavior: 'smooth' }); }); }
  }
  // a picture that won't load: the business shows its initial, a menu item shows no picture
  document.addEventListener('error', function (e) {
    var g = e.target; if (!g || g.tagName !== 'IMG' || !(app.contains(g) || g.closest('#pay'))) return;
    if (g.dataset.i) { var d = document.createElement('div'); d.className = 'av'; d.textContent = g.dataset.i; g.replaceWith(d); } else if (g.closest('.it')) g.remove();
  }, true);
  window.addEventListener('scroll', spy, { passive: true });

  // ---------------------------------------------------------------- loading and keeping up to date
  function loadInfo() {
    return rpc('qr_table_info', { p_code: code }).then(function (d) {
      if (!d) { info = null; closeSheet(); message('This code has changed', 'Please scan the card on your table again, or ask your server.'); return; }
      var changed = JSON.stringify(d) !== JSON.stringify(info); info = d; document.title = d.venue.name + ' · Table ' + d.table;
      if (changed) {
        dropGone(); paint();
        if (sheet && !sending) { keep(); var i = sheet.kind === 'item' && itemOf(sheet.id); if (sheet.kind === 'item' ? !i || i.sold_out : !cart.length || !d.open) closeSheet(); else if (document.activeElement.tagName !== 'INPUT') paintSheet(); }
      }
    });
  }
  function loadStatus() {
    if (!keys.length) return Promise.resolve();
    return rpc('qr_status', { p_keys: keys.slice(-30).map(function (k) { return k.key; }) }).then(function (d) {
      var was = {}; orders.forEach(function (o) { was[o.key] = o.status; });
      var changed = JSON.stringify(d) !== JSON.stringify(orders); orders = d || [];
      orders.forEach(function (o) { if (o.kind === 'order' && was[o.key] && was[o.key] !== o.status) { toast((ST[o.status] || ST.waiting)[0]); if (navigator.vibrate) navigator.vibrate(150); } });
      if (changed && info) paint();
    });
  }
  var tick = 0;
  setInterval(function () {
    if (document.visibilityState !== 'visible' || !info) return; tick++;
    var live = orders.some(function (o) { return ['waiting', 'accepted', 'making'].indexOf(o.status) >= 0; });
    if (live || tick % 6 === 0) loadStatus().catch(function () {});
    if (tick % 6 === 0) loadInfo().catch(function () {});
  }, 8000);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && info) { loadInfo().catch(function () {}); loadStatus().catch(function () {}); } });
  function start() { loadInfo().then(loadStatus).catch(function (e) { if (info) return; message('Can\'t load the menu', esc(e.message)); app.querySelector('.center .sub').insertAdjacentHTML('afterend', '<button class="cta q" style="max-width:220px" id="again">Try again</button>'); document.getElementById('again').onclick = start; }); }
  if (!code) message('Scan the card on your table', 'Open your camera and point it at the QR code to see the menu and order.'); else start();
})();
