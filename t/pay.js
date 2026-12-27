/* "Pay your part" (Dec 26, 2026): guests open their table's bill from the QR card and pay their own items, an even share, or
 * everything. The server works out every amount (qr_bill) and refuses a payment if the bill changed since the guest saw it
 * (qr_bill_pay). Step 1: test payments in demo businesses only, so no card is ever typed or charged here. */
window.BCPay = function (ctx) {
  var esc = ctx.esc, money = ctx.money, box = null, d = null, screen = null, pick = null, tip = 0, busy = false, err = '', seq = 0, timer = null, num = '', receipt = null, all = false; // all = paying every open bill at the table
  var K = 'bc_t_pay', key = ctx.read(K, null); // one secret for this phone, so only it can see and change its own part
  if (!key || Date.now() - key.at > 12 * 3600e3) { key = { id: ctx.uuid(), at: Date.now() }; ctx.save(K, key); }
  var svg = function (p, s) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (s || 2) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>'; };
  var I = {
    back: svg('<path d="m15 18-6-6 6-6"/>', 2.4), tick: svg('<path d="M20 6 9 17l-5-5"/>', 4),
    items: svg('<path d="m3 17 2 2 4-4M3 7l2 2 4-4M13 6h8M13 12h8M13 18h8"/>'), even: svg('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>'),
    whole: svg('<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1ZM8 8h8M8 12h8M8 16h5"/>'),
    heart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#DB2777" d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>'
  };
  var list = function (a) { return a.length < 2 ? a[0] || '' : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; };

  function call(act, name, extra) { // the last thing the guest did wins; an older answer is dropped
    var n = ++seq, args = { p_code: ctx.code, p_key: key.id };
    if (name) Object.keys(extra).forEach(function (k) { args[k] = extra[k]; }); else args.p_act = act;
    return ctx.rpc(name || 'qr_bill', args).then(function (r) { if (n === seq && box) { took(r); } return r; });
  }
  function took(r) {
    var was = JSON.stringify(d); d = r;
    if (d.bill && !busy) pick = d.bill.me.units.slice();
    if (!receipt && d.bill && screen === null) screen = d.bill.me.step === 'whole' ? 'pay' : d.bill.me.step;
    if (JSON.stringify(d) !== was) paint();
  }
  function poll() { if (box && document.visibilityState === 'visible' && !busy) call(null).catch(function () {}); }
  function go(step, more) { // the server says no if the table is already paying another way
    var act = { step: step }; if (more) Object.keys(more).forEach(function (k) { act[k] = more[k]; });
    var nm = ctx.name(); if (nm && d.bill && !d.bill.me.name) act.name = nm;
    act.check = d.bill.check; busy = true; err = '';
    return call(act).then(function () { busy = false; screen = step === 'whole' ? 'pay' : step; tip = 0; paint(); })
      .catch(function (e) { busy = false; err = e.message; paint(); poll(); });
  }
  function toggle(id) {
    var at = pick.indexOf(id); if (at >= 0) pick.splice(at, 1); else pick.push(id);
    err = ''; busy = true; paint();
    var mine = seq + 1;
    call({ step: 'items', units: pick, check: d.bill.check }).catch(function (e) { err = e.message; }).then(function () { if (mine === seq) { busy = false; if (d.bill) pick = d.bill.me.units.slice(); paint(); } });
  }
  var due = function () { return all ? d.table.due : d.bill.me.amount; };
  // the whole table is one payment on each bill; the guest sees them as one
  function together(m) {
    if (!m || !m.grp) return m;
    var g = d.mine.filter(function (x) { return x.grp === m.grp; }), sum = function (k) { return g.reduce(function (a, x) { return a + (x[k] || 0); }, 0); };
    return { id: m.id, amount: sum('amount'), tip: sum('tip'), hearts: sum('hearts'), got: sum('got'), left: 0, saved: g.every(function (x) { return x.saved; }), last4: m.last4 };
  }
  function pay() {
    var b = d.bill, amt = due(); busy = true; err = ''; paint();
    (all ? call(null, 'qr_table_pay', { p_expect: amt, p_tip: tipCents() }) : call(null, 'qr_bill_pay', { p_check: b.check, p_expect: amt, p_tip: tipCents() })).then(function (r) { busy = false; receipt = r.mine[0].id; screen = 'done'; tip = 0; all = false; paint(); if (navigator.vibrate) navigator.vibrate(120); })
      .catch(function (e) { busy = false; err = e.message; paint(); poll(); });
  }
  function save() {
    if (num.replace(/\D/g, '').length < 10) { err = 'Enter a 10-digit mobile number'; paint(); return; }
    busy = true; err = ''; paint();
    call(null, 'qr_bill_save', { p_part: receipt, p_phone: num }).then(function () { busy = false; paint(); }).catch(function (e) { busy = false; err = e.message; paint(); });
  }
  var tipBase = function () { return all ? (d.tip_on_pretax ? d.table.sub : d.table.due) : d.tip_on_pretax ? d.bill.me.sub : d.bill.me.amount; };
  var tipCents = function () { return Math.min(Math.round(tipBase() * tip / 100), due()); };

  // ---------------------------------------------------------------- screens
  function top(t, back) { return '<div class="pt">' + (back ? '<button class="pbk" data-p="' + back + '" aria-label="Back">' + I.back + '</button>' : '') + '<h1>' + t + '</h1></div>'; }
  function choice(p, icon, h, s) { return '<button class="pch" data-p="' + p + '"' + (busy ? ' disabled' : '') + '>' + icon + '<span><b>' + h + '</b><small>' + s + '</small></span></button>'; }
  var ER = function () { return '<p class="err" role="alert">' + esc(err) + '</p>'; };
  function tableBtn() { return d.table && d.table.n > 1 ? choice('table', I.even, 'Pay for the whole table', (d.table.n === 2 ? 'Both' : 'All ' + d.table.n) + ' bills together, ' + money(d.table.due)) : ''; }
  function home() {
    var b = d.bill, paid = b.others.filter(function (o) { return o.paid; }).map(function (o) { return o.name; }), on = b.others.filter(function (o) { return !o.paid && (o.step === 'items' || o.step === 'even'); }).map(function (o) { return o.name; });
    var n = b.items.length, note = paid.length ? list(paid) + ' paid already' : b.paid ? money(b.paid) + ' is paid already' : on.length ? list(on) + (on.length > 1 ? ' are ' : ' is ') + (b.mode === 'even' ? 'splitting it evenly' : 'picking what they had') : n + ' item' + (n === 1 ? '' : 's') + ', tax included';
    return '<div class="pdue"><span>' + (b.paid ? 'Left to pay' : b.label ? esc(b.label) : 'Your table’s bill') + '</span><strong>' + money(b.due) + '</strong><span>' + esc(note) + '</span></div>' +
      (b.mode !== 'even' ? choice('items', I.items, 'Pay for my items', 'Tap what you had') : '') + (b.mode !== 'items' ? choice('even', I.even, 'Split it evenly', 'Everyone pays the same') : '') +
      choice('whole', I.whole, b.paid ? 'Pay what’s left' : d.table ? 'Pay this whole bill' : 'Pay the whole bill', d.table ? 'Only this bill' : 'The table is done after this') + tableBtn() + ER() + (d.bills.length > 1 ? '<button class="cta q" data-p="bills">Not your bill?</button>' : '');
  }
  function items() {
    var b = d.bill;
    return top('What did you have?', 'home') + '<div class="pls">' + b.items.map(function (i) {
      var on = pick.indexOf(i.id) >= 0 && !i.done, note = i.done ? (i.payers.indexOf('You') >= 0 ? 'You paid for this' : 'Paid by ' + list(i.payers)) : on && i.with.length ? 'Shared with ' + list(i.with) : i.with.length ? list(i.with) + (i.with.length > 1 ? ' have' : ' has') + ' this. Tap to share it.' : i.part ? 'Part of this is paid' : '';
      return '<button class="pit' + (on ? ' on' : '') + '" data-u="' + esc(i.id) + '" aria-pressed="' + on + '"' + (i.done ? ' disabled' : '') + '><i>' + I.tick + '</i><span><b>' + esc(i.name) + '</b>' + (i.opts ? '<small>' + esc(i.opts) + '</small>' : '') + (note ? '<small>' + esc(note) + '</small>' : '') + '</span><em>' + money(i.cents) + '</em></button>';
    }).join('') + '</div>' + ER() + '<div class="pft"><button class="cta" data-p="pay"' + (busy || !b.me.amount ? ' disabled' : '') + '>' + (!pick.length ? 'Tap your items' : busy ? 'Adding it up…' : 'Next: ' + money(b.me.amount) + ' with tax') + '</button></div>';
  }
  function even() {
    var b = d.bill, dis = busy || b.fixed;
    return top('Split it evenly', 'home') + '<div class="pev"><span>How many are splitting?</span><div><button data-w="-1" aria-label="One less"' + (dis || b.ways <= 2 ? ' disabled' : '') + '>−</button><strong>' + b.ways + '</strong><button data-w="1" aria-label="One more"' + (dis || b.ways >= 20 ? ' disabled' : '') + '>+</button></div><b>' + money(b.me.amount) + '</b><span>each, with tax</span>' + (b.fixed ? '<span>Somebody paid already, so this can’t change.</span>' : '') + '</div>' + ER() +
      '<div class="pft"><button class="cta" data-p="pay"' + (busy ? ' disabled' : '') + '>Pay my share</button></div>';
  }
  function payScreen() {
    var b = d.bill, t = tipCents(), a = due();
    return top('Add a tip?', all ? 'untable' : b.me.step === 'whole' ? 'home' : b.me.step) + '<div class="ptp">' + d.tips.map(function (p) { return '<button class="' + (tip === p ? 'on' : '') + '" aria-pressed="' + (tip === p) + '" data-tip="' + p + '">' + p + '%<small>' + money(Math.round(tipBase() * p / 100)) + '</small></button>'; }).join('') + '</div>' +
      '<p class="sub">The tip is on ' + (all ? 'the whole table' : 'your part only') + (d.tip_on_pretax ? ', before tax' : '') + '. Tap again to take it off.</p><div class="psum"><div><span>' + (all ? d.table.n + ' bills, with tax' : 'Your part, with tax') + '</span><span>' + money(a) + '</span></div><div><span>Tip</span><span>' + money(t) + '</span></div><div class="tot"><span>You pay</span><span>' + money(a + t) + '</span></div></div>' + ER() +
      '<div class="pft"><button class="cta" data-p="go"' + (busy || !a ? ' disabled' : '') + '>' + (busy ? 'Paying…' : 'Pay ' + money(a + t)) + '</button>' + (d.test ? '<p class="sub ptest">Test payment. No card is charged.</p>' : '') + '</div>';
  }
  function done(m) {
    return '<div class="pok">' + '<svg viewBox="0 0 96 96" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="48" cy="48" r="44"/><path stroke-width="7" d="M29 49.5 42.5 63 68 35"/></svg><h1>You paid ' + money(m.amount + m.tip) + '</h1><p class="sub">' + (m.tip ? 'That includes a ' + money(m.tip) + ' tip. ' : '') + (m.left > 0 ? 'The table has ' + money(m.left) + ' left to pay.' : 'The whole table is paid.') + '</p></div>' +
      '<div class="psv"><div class="pht">' + I.heart + '<h2>' + (m.saved ? (m.got ? m.got + ' Hearts saved' : 'Receipt on its way') : m.hearts ? 'You earned ' + m.hearts + ' Hearts' : 'Get your receipt') + '</h2></div>' +
      (m.saved ? '<p class="sub">Your receipt is on its way to •••• ' + esc(m.last4) + '.</p>' : '<div class="f"><label for="pnum">Mobile number, for your ' + (m.hearts ? 'Hearts and receipt' : 'receipt') + '</label><input id="pnum" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" value="' + esc(num) + '"></div>' + ER() + '<button class="cta" data-p="save"' + (busy ? ' disabled' : '') + '>' + (busy ? 'Saving…' : m.hearts ? 'Save Hearts and text receipt' : 'Text my receipt') + '</button>') + '</div>' +
      (m.left > 0 ? '<button class="cta q" data-p="again">Back to the table’s bill</button>' : '') + '<button class="cta q" data-p="close">Back to the menu</button>';
  }
  function which() { return top('Which bill is yours?') + d.bills.map(function (b) { return '<button class="pch" data-bill="' + esc(b.check) + '"' + (busy ? ' disabled' : '') + '><span><b>' + esc(b.label) + '</b><small>' + esc(b.items) + '</small></span><em>' + money(b.due) + '</em></button>'; }).join('') + tableBtn() + ER(); }
  function blank(h, p) { return '<div class="center"><h1>' + h + '</h1><p class="sub">' + p + '</p><button class="cta q" style="max-width:240px" data-p="close">Back to the menu</button></div>'; }

  function paint() {
    if (!box) return;
    var f = document.activeElement, typing = f && f.id === 'pnum'; if (typing) num = f.value;
    var y = box.scrollTop, m = d && receipt ? together(d.mine.filter(function (x) { return x.id === receipt; })[0]) : null, h;
    if (all && d && !(d.table && d.table.n > 1) && screen === 'pay') { if (busy) return; // just paid: the thank-you screen is next
       all = false; screen = d.bill ? 'home' : null; err = 'The bills changed. Have another look.'; }
    if (!d) h = '<div class="center">' + (err ? '<h1>Can’t open the bill</h1><p class="sub">' + esc(err) + '</p><button class="cta q" style="max-width:240px" data-p="retry">Try again</button>' : '<div class="spin"></div>') + '</div>';
    else if (screen === 'done' && m) h = done(m);
    else if (!d.ready) h = blank('Please pay your server', 'Paying by phone isn’t on here right now.');
    else if (all && screen === 'pay') h = payScreen();
    else if (d.bills.length > 1 && (!d.bill || screen === 'bills')) h = which();
    else if (!d.bill && (d.mine.length || ctx.ordered())) h = blank('All paid', 'Nothing left to pay at this table. Thanks for coming.');
    else if (!d.bill) h = blank(screen && screen !== 'home' ? 'All paid' : 'No bill yet', screen && screen !== 'home' ? 'Nothing left to pay at this table. Thanks for coming.' : 'Your table’s bill shows here once staff ring in your order.');
    else h = screen === 'items' ? items() : screen === 'even' ? even() : screen === 'pay' ? payScreen() : home();
    box.innerHTML = '<main class="pay"><div class="hd">' + ctx.avatar() + '<div><b class="pvn">' + esc(ctx.info().venue.name) + '</b><p class="sub">Table ' + esc(ctx.info().table) + '</p></div>' + ctx.lookBtn() + '<button class="look" data-p="close" aria-label="Close the bill">' + svg('<path d="M18 6 6 18M6 6l12 12"/>') + '</button></div>' + h + (screen === 'items' || screen === 'even' || screen === 'pay' ? '' : ctx.powered) + '</main>';
    box.scrollTop = y;
    if (typing) { var i = document.getElementById('pnum'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
  }
  function act(p) {
    if (p === 'close') { if (history.state && history.state.pay) history.back(); else close(); return; }
    if (p === 'retry') { start(); return; }
    if (busy) return;
    if (p === 'table') { all = true; tip = 0; err = ''; screen = 'pay'; paint(); return; }
    if (p === 'untable') { all = false; tip = 0; err = ''; screen = 'bills'; paint(); return; }
    if (p === 'home') { tip = 0; go('home'); } else if (p === 'items' || p === 'even') { if (d.bill.me.step === p) { screen = p; err = ''; paint(); } else go(p); }
    else if (p === 'whole') go('whole'); else if (p === 'pay') { screen = 'pay'; tip = 0; err = ''; paint(); } else if (p === 'go') pay(); else if (p === 'save') save();
    else if (p === 'bills') { screen = 'bills'; paint(); } else if (p === 'again') { receipt = null; screen = 'home'; err = ''; paint(); poll(); }
  }
  function click(e) {
    var t = e.target.closest('button'); if (!t || !box) return;
    var x = t.dataset; e.stopPropagation(); // the menu underneath listens too
    var n = document.getElementById('pnum'); if (n) num = n.value;
    if (x.lookBtn !== undefined) { ctx.flip(); paint(); return; }
    if (x.p) act(x.p); else if (x.u) toggle(x.u); else if (x.tip) { tip = tip === Number(x.tip) ? 0 : Number(x.tip); paint(); }
    else if (x.w && !busy) go('even', { ways: d.bill.ways + Number(x.w) });
    else if (x.bill) { busy = true; screen = null; call({ check: x.bill, step: 'home' }).catch(function (er) { err = er.message; }).then(function () { busy = false; screen = 'home'; paint(); }); }
  }
  function start() { err = ''; d = null; screen = null; paint(); call(null).catch(function (e) { err = e.message; paint(); }); }
  function close() { if (!box) return; clearInterval(timer); seq++; box.remove(); box = null; receipt = null; busy = false; all = false; document.body.style.overflow = ''; }
  window.addEventListener('popstate', close);
  document.addEventListener('visibilitychange', poll);
  return { open: function () {
    if (box) return;
    box = document.createElement('div'); box.id = 'pay'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Your bill'); document.body.appendChild(box); document.body.style.overflow = 'hidden';
    box.addEventListener('click', click); history.pushState({ pay: 1 }, ''); timer = setInterval(poll, 3000); start();
  } };
};
