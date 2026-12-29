/* BarChata web app - for guests who scan a venue QR code or get a /join link.
 * Same accounts, Hearts and check-ins as the BarChata Social app (one Supabase project).
 * Plain JavaScript on purpose: the landing site is static, so there is no build step.
 *
 * Join our rewards (Oct 31, 2026): when a business has a welcome offer ("15% off your next visit"), the scan page shows
 * a "Join <business> rewards" card. Signed-in members join in one tap; anyone else gives their name and email or mobile
 * (no account needed) and gets a code to show the business. Bonus Hearts need a free account: they are added on the
 * Home screen once the person has one (same confirmed email). Server: arena-play join_offer / join_rewards / claim.
 *
 * Coaster (Nov 23, 2026): barchata.com/s is the QR on the generic coaster every business gets. It finds the business
 * from the phone's location (or a name search) and opens that business's /scan/<code> page.
 *
 * Place page (Nov 23, 2026, "Sip. Scan. Spark."): /scan/<code> is the guest's home for the night at that business:
 * check in, join offer, what's live on BarTV (Play now), specials running now, Hearts progress and rewards, menu,
 * Wi-Fi, what's coming up, and at the end of the night a ride home and "How was tonight?". Sections only show when
 * the business has them; their order follows the time of day.
 *
 * Gifts (Dec 19, 2026): barchata.com/gift lets a signed-in member send a food or drink gift with their Hearts at a
 * business (one of its rewards) to anyone - they share the link themselves (text, WhatsApp, email). barchata.com/g/<code>
 * is the friend's gift: no account needed, a QR to show the business, which redeems it on the BarChata register.
 * Unused gifts expire after 90 days and the Hearts go back to the sender. Server: gift_* functions.
 *
 * Waitlist (Dec 20, 2026): barchata.com/w/<code> is a guest's spot on a business's waitlist (linked in their text),
 * barchata.com/wl/<code> is the QR at the door to join it. No account needed. Server: wait_* functions.
 */
(function () {
  const cfg = window.BC_CONFIG || {};
  const sb = window.supabase.createClient(cfg.url, cfg.anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'bc-web-auth' },
  });
  // www.barchata.com works too, but sign-in only returns to barchata.com (Supabase's allowed list).
  const AUTH_HOME = location.hostname === 'www.barchata.com' ? 'https://barchata.com' : location.origin;
  const $app = document.getElementById('app');
  const MIN_AGE = 18;
  const PENDING = 'bc_pending_scan';
  const APP_STORE_LIVE = true; // flip when the App Store listing is approved
  const STORE_A = '<svg viewBox="0 0 256 315" width="18" height="22" aria-hidden="true" style="flex:none"><path fill="currentColor" d="M213.803 167.03c.442 47.58 41.74 63.413 42.197 63.615c-.35 1.116-6.599 22.563-21.757 44.716c-13.104 19.153-26.705 38.235-48.13 38.63c-21.05.388-27.82-12.483-51.888-12.483c-24.061 0-31.582 12.088-51.51 12.871c-20.68.783-36.428-20.71-49.64-39.793c-27-39.033-47.633-110.3-19.928-158.406c13.763-23.89 38.36-39.017 65.056-39.405c20.307-.387 39.475 13.662 51.889 13.662c12.406 0 35.699-16.895 60.186-14.414c10.25.427 39.026 4.14 57.503 31.186c-1.49.923-34.335 20.044-33.978 59.822M174.24 50.199c10.98-13.29 18.369-31.79 16.353-50.199c-15.826.636-34.962 10.546-46.314 23.828c-10.173 11.763-19.082 30.589-16.678 48.633c17.64 1.365 35.66-8.964 46.64-22.262"/></svg>', STORE_G = '<svg viewBox="0 0 256 283" width="19" height="21" aria-hidden="true" style="flex:none"><path fill="#ea4335" d="M119.553 134.916L1.06 259.061a32.14 32.14 0 0 0 47.062 19.071l133.327-75.934z"/><path fill="#fbbc04" d="M239.37 113.814L181.715 80.79l-64.898 56.95l65.162 64.28l57.216-32.67a31.345 31.345 0 0 0 0-55.537z"/><path fill="#4285f4" d="M1.06 23.487A30.6 30.6 0 0 0 0 31.61v219.327a32.3 32.3 0 0 0 1.06 8.124l122.555-120.966z"/><path fill="#34a853" d="m120.436 141.274l61.278-60.483L48.564 4.503A32.85 32.85 0 0 0 32.051 0C17.644-.028 4.978 9.534 1.06 23.399z"/></svg>';
  const PLAY_STORE_LIVE = true; // flip when the Google Play listing is live

  // ------------------------------------------------------------------ helpers
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toast = (msg) => { const t = document.getElementById('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 3200); };
  const render = (html, auth) => { $app.classList.toggle('auth', !!auth); $app.innerHTML = html; window.scrollTo(0, 0); };
  const go = (path) => { history.pushState({}, '', path); route(); };
  const loading = () => render('<div class="center"><div class="spinner"></div></div>');
  const initial = (name) => esc((name || '?').trim().charAt(0).toUpperCase());

  // Official BarChata mark (assets/barchata-icon.png, same file) inside the page, so the header logo can't fail to load.
  const LOGO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAD4AAABACAYAAABC6cT1AAAM+0lEQVR42t1ba4xd1XX+vrX3uc+ZcUiRMQqEh8djx24VWhBpi8TgNBKioSGmuU5TVUn7I6mEVKVpE0QE9bnX0yhuo9AipVSkaRvlR0U9JK3b0AcU4oE0VQOWIGIm9phEQsRJISnU87ivs/da/XHvNeNhnp47YGdL98d9nbO/vd5rfYfow7IKHCoA9yOe+Wxs++XB/LtCsHdCcFtQ/KwaQIBLXgOAI0yASYo9YiLHJMZnCrXnp878JoVgD4j9UHb+cs6LGwKcQlCD9TZhh3a/Pbbjvkyx14AbEsHFjkQWDa24tn3mHZE4IhrQClr3wm+J8HGN4chZh1CB4/hrB/2GADcDUQVZg3akO/LuTPnRoPbeYsENIhoamSGLpiAMBiHXdi8zGAiFgU4gpURAT9Qbse29fEPE/srffeJrZPewU0hvH5sK3A7D9VS6ne640ZwcIPAriRPMtyKiWgBJAMKNahRgBNTMTEg/kBeoAWr6NCCfTQ4c/1pvT+tVf65jE0TakXJ9bPvlifkxNXwkEWKmpQaYktww2BWVwaAGsJyjeCHa0Z6g4tO52olvrVf6XKst9y7YqO78HRKH8l62nm5EI6AkHN7AZQYFzAbyzgXVIMShZ38wePC6Lx7LFmrkhoD3nIjdN5xvvuq+WEj44Ubb0I4ahXxDAS+hApGkGyw6tDP9djPLfmvLH3//pKWjnrWJcM7Ae6f3k3T4skHnHsx5uWGmHoKBTrhpKr1uP2BmcUvB+SzaS0HtA6Xa9DdXA8/VJN0YG97uzP1bIhw+3YhBhB7n4TKzkPfiKWiGiA+Wayf+aSXwXMmmG+nOK0XwH164fbZ5/oLuLVVo4iGJY9aO+v6B2sl/Wc7muRxoS6/e2hT/ZE5kZLYV33R7XjN4gyYO9MJ6CLa3PDb91FLJjrwuZE2B9o1RX4d/sOBlZLYZw4UCGp3kQbJoSqBMh8P2masuwW6YpWdjPesNDleE44jzR390qFRwe0/Xz3/1Xho8Xb2tsZi4K+dayVdYg2LP2drNxc5sNt3xnpJ3j863NQC44EAvivdhqOT8fMs+OlA7/qWF9s6FuTewuzRv4ZnEcXszMyUXaUQfQs+ySSWXfcsNALfE02B2GvDXFKtTL/ZqjA6w8Y5DqyPcVS647c1MQz9BW3cTnmDiuOTLE3QLXt3Ul9b5fzSzYFhfNUaCWVAt5t1F0cLdJAxTnYNkr7TE2J7LGiGbNEM52Jkb9wW0I+CFyKLNCdkEjPb6OJw3dJ2ogSQSA8Q7stA9DY2GuZYa1pcmGwHzDoFi1xQOnPyupRCPPRUS4zqXte8qF/zgTD0Esm8OzbpVSxu0DzLKt0uJZrMABvNyFvZ6y/IMwZmnESpF+FLbRUeRcjuTbaq62yJuLia8KXF0p5tqXS++moCoZrGQ87n5Vvg9AHd0MAOYT4cvo7lJAwaDGfombYMWPCVT+/7Awent/bhme+wdN5rqp4S8NURDK6iKUFbzLV4AU8yWCzrMu5//cUeydL9eLMjQzHxfpd2LqyAxb+moR3UiogqiuoyLq4JVANXFn++pEJMvE9WJSH73CQBPNGs79onw/nLebau3Y+QKuQYBZtHilpIfarbxAQB/SXvg2mTu1OyTRS/X1zNVoH8lphm0lFBa0Z4r80PvZK2mBnAj/TKrwI0D2D+O2Eh3XukE/+CE18w2VUWWd8gGxKGcyHymEwMHp/dy7uDwzyPI02YQA/peN5dylCzgmWLt+C+QtI0Cfy217hQgc+kV2zzzTwo53FghBBtgiYBqeJU5+zmhuhuLiYja+vtWawgnRhIKC/0EDQCsTQRLR/1A7YX/iRG/aUBDeCaQLKPu0LznRQy4UWD6a9ZvUS9KRMwQNuXatYlgH7s2KY9NP9UO9oWBohM10xU2Y46EmdwsZrKrHQ04TxoL616XHotpCpG83ddoxVcTEbHltMrATm9fLxOYvkX7GMKWbUdvlkbVoNUpsHzPyVNqeLyUJ7Gc1Am2oyEadwls8yVNnnvjf01r9ygNIGmPoNdwX8bOQ6c/fYkoWVTbtH4Yug5nDgCQbtYhT2gnLfX/2WjFzJHLqzsAI71gE1X8zK0J21SJdxOidsP9JKg1RVbHJBemR1vOpMKaTVcM1v5pAW9lr2vVLnFAmxc68mpHyrl2+xJPFqPCVoEUxX4qZD0qBjBAfrFYcN7M4pIdZMC8EAK8JCD/1wk749kLdnW8ulm8xdQ6AXRpZ2u5TnvnOU/ieOJ4RTuYbaqH3yy7TiGowup+++WI8u5GW4Hl2mbsNkYEPxCBfZ0XuJqTMMvcx4o5GQpqYdkstJuyAnxcVPjfjUz73lFddNSbYkZWgWNtIjTSHVc7hzvqzajA0g0J66i5NDN9uZjER6T0Fv0OgMliwu7cuc+lGQBCk03J/ysVAICC9+edvDUobFnKCaGFhAbiWd79/I+FH3++JcRDPhEApv3G3eVKDAAAav1xoF27JvePx/qBnX9WyrmbTzc1rth5NYORFPLLZ0ZIAv9Qs6UtIZ1hE7x7n1JWM7DTeYGyBm1UR+4r5vn7s40YZEXQ0JwXmW/FU8WB/BED6DtjlampuQMjDw8U5PbTjZUbd+fac9wIuwp7KgTGu1XeRLCxkavayi/kPH91piPpFRukCtNC3vlWK36en/rOvKWj3mO882XO4d52tPcT/cvjzMBOkCTNQIx3+3qT3YlGpYKjky/zpj0TNt7dR2V3RztYg3YrTEN3kza25/JMw0ea0T5ZcNwy01hFvXst7kTcfCO8kLH0t2kKQXUicuFMfPbAyJGBnLzvdFOj9IHQ0+urB7PvDRycHl5vi8sOXb2lNZdsU2/XE3yPGW4r5mRLvRUR1FbVzA5dzGI573wW462F9OTDveEoFyYBrbGdI2Z4RqMlwdA36hYBE8E3YThlhiiCEogYI+atQ+PMCVEEoAS9woZM+TOgXWyGrQMF8QBQbymyDuA17c3MsqEBn8zNx88Njk3f+bppaYfoU3HcPx5n05E/GCi4z8/UQ0awb2GonBMIAbOOpye7NTEX1e4dTUE0Q1AgRIMaYoe2sHYeXQ90vaF/X6qe+BDGIQtJgDyLDVGBcBxx7sDIV8sFd/tMPWRkf8Brh5qFgZy4hQdQzxRq1ibpFjQu0K2r2W0Gcj3mRZgOlr1vtePf5bcN/jZ+eCwu5Ny+bvZsBlar4B3YXRpifKyQyPUzjY2DN4N5IQ2WCXAEglfMrAjjWw18VznHi083N86zMbOQOPHFnKCd6aF89cSnrRtMF7filiX/zKZXb/X0Dxdy7roNSt4EiImnM9i+Qjp9ZOGX9bF3XOFN70s8b5upx9B1WFwf2cAUoAyVHNuZvhRV7yzVTn4lTSHVRZJeE93rhbveftGlpeJfJ172zdRjBOF4DlIYKns/34oHBqrTY/bAtQl+eMywp2JHJ8e5t4ZgBjZrO79cyMuHZ+shdkYuy0u/W0KrweCFrpwTtKLBgX+TtbNq6TPfe3E1aifXxF+t7bw37/iJ+ZaqrSMZMbMwVHS+0dKHSgenK5aOetQm4kIJ9CIKCaunI3+e8/JxITDbVBgsLpIWAUriyGLSGcM2Mj2dIx9V4N5cevy/FjOsz43S2aVIsQatV0f+yAlrzbbZWio5NYsDOXFtteeK5n8J1an53jxtSWZ01w6z2sgtRv5hUOwtJov6pQa0MkVUe0mEx5zg8UT0Qd5z8hQAHK7AVQ6fSXw2SOIFBCkwPgXesmvHi97Jpe1gthLxXhWaTyiOeFWpN/ToF6tRqhf+xv509zXNZrguZtxGqFdwxgv/z4lOJpqcZG3qlaUE1De+eppCqlUYqsNvq5tMAhgKBlsuxJhBvYDeS7ud6XsHx6Yf6+UIa36+ZQ1SsxRyFKNyU3Ui8hyKIK71iYT56s7PlnJy10ocGTOoEzDnGbNolXJt+h8thWdt/dPSjhRHX2dS41MTtlZ1Pncb71VH+V0X1Vs6KeDWti49YFSFJo6SeMQsxt8o155/aC288TdrreykqqOONWi9aXeW8u6SVlRdErRZzCcU79DIIm4/30GvGs5QgzXTHVeBfDYqSnEJ/puahcG880H1lZbavqHaySfOd9ArSvwoRoWAReOfFBIZCGpnObTugzFxS8n7TPXpZsZfvlBAL5+5dR3aXLrr1mKCf55raeQCNpSZhZwXX/BEK9pf/Eibn7yq9kJzow/BvanAz1A8090XNRifJfC2btwWM4sgZajgmAU9FYBPlNIT4xt58O38UfU9HWbSHMKXigkvawVVEKYGHSo4l/O0EOMDiU+uLaUnxu0wnOG1pw4vlOWXjNkHdv5uKS/7ZuqhTTAZygvNgFawRx2ZJgdOrDknPu9VvaeqzXTXCMSeimplL3RmgAj+VSPvL9SOf3092dWFIfHuowsRurvkZKgeTc3wmPP4XHLPiX8/Y/9TIMcRcYHP1P8fB2MdOnTD+l0AAAAASUVORK5CYII=';
  function header(right) {
    return '<div class="top"><a class="logo" href="/app" data-link><img src="' + LOGO + '" alt="BarChata"><span>Bar<b>Chata</b></span></a>' + (right || '') + '</div>';
  }

  function scanCodeFromPath() {
    const m = location.pathname.match(/^\/scan\/([^/?#]+)/i);
    if (!m) return null;
    try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; }
  }
  const codeForms = (code) => (code.startsWith('@') ? [code, code.slice(1)] : [code, '@' + code]);

  function rememberScan(code) { try { sessionStorage.setItem(PENDING, JSON.stringify({ code, at: Date.now() })); } catch (e) {} }
  function takeScan() {
    try {
      const raw = sessionStorage.getItem(PENDING); if (!raw) return null;
      sessionStorage.removeItem(PENDING);
      const v = JSON.parse(raw); return Date.now() - v.at < 30 * 60 * 1000 ? v.code : null;
    } catch (e) { return null; }
  }

  // Arena (barchata.com/play) sends players here to sign in, then back to their game.
  const RETURN = 'bc_return_to';
  function takeReturn() {
    try {
      const v = JSON.parse(localStorage.getItem(RETURN) || 'null');
      if (!v) return null;
      localStorage.removeItem(RETURN);
      return Date.now() - v.at < 30 * 60 * 1000 && /^\/(play(\/[A-Za-z0-9]{6})?|gift|gift\/ask|g\/[A-Za-z0-9-]{8,12}|b\/[A-Z0-9]{10}|bargrub(\/[0-9a-f-]{36})?)$/.test(v.path) ? v.path : null;
    } catch (e) { return null; }
  }

  function formatDob(v) {
    const d = (v || '').replace(/\D/g, '').slice(0, 8);
    if (d.length <= 4) return d;
    if (d.length <= 6) return d.slice(0, 4) + '-' + d.slice(4);
    return d.slice(0, 4) + '-' + d.slice(4, 6) + '-' + d.slice(6);
  }
  function checkDob(v) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v || '')) return 'Enter your date of birth as YYYY-MM-DD.';
    const [y, m, d] = v.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return 'That date does not exist.';
    const now = new Date();
    let age = now.getFullYear() - y;
    if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) age--;
    if (age > 120) return 'Please check the year.';
    if (age < MIN_AGE) return 'BarChata is for people of legal drinking age.';
    return null;
  }

  const cleanHandle = (v) => (v || '').toLowerCase().replace(/^@+/, '').replace(/[^a-z0-9_]/g, '').slice(0, 30);
  async function checkHandle(h) {
    if (!/^[a-z0-9_]{3,30}$/.test(h)) return 'Your BarCode needs 3 to 30 letters, numbers or underscores.';
    const { data } = await sb.rpc('resolve_handle', { p_handle: h }).then((x) => x, () => ({ data: null }));
    if (data && data.found) return '@' + h + ' is taken. Try another.';
    return null;
  }
  async function saveHandle(uid, h, name) {
    return sb.from('profiles').update({ username: h, full_name: name || h }).eq('id', uid);
  }

  const SCAN_COLS = 'id, name, address, city, cover_image, logo_url, is_active, primary_barcode, owner_id, wifi_ssid, country, lat, lng, timezone, is_demo';
  async function findVenue(code) {
    for (const form of codeForms(code)) {
      const { data, error } = await sb.from('venues').select(SCAN_COLS).eq('primary_barcode', form).limit(1).maybeSingle();
      if (error) throw error;
      if (data) return data;
    }
    // Printed before the owner renamed their handle.
    const { data: r } = await sb.rpc('resolve_handle', { p_handle: code }).then((x) => x, () => ({ data: null }));
    if (r && r.venue_id) {
      const { data } = await sb.from('venues').select(SCAN_COLS).eq('id', r.venue_id).maybeSingle();
      return data;
    }
    return null;
  }

  // Where the phone is (Nov 10, 2026): a venue's printed code is its public BarCode, so the server only pays
  // Hearts for it when the phone is near the venue. Null if location is refused or slow (the check-in is still saved).
  // Nov 23, 2026: Wi-Fi/cell location first (answers in a second or two indoors, accurate to about 20-100 m, which
  // is plenty for the 300 m rule), GPS only if that fails. One fix is shared by the coaster page and the check-in.
  let lastFix = null;
  function locate() {
    if (lastFix && Date.now() - lastFix.at < 120000) return Promise.resolve(lastFix);
    return new Promise((resolve) => {
      if (!navigator.geolocation) { resolve({ error: 'unsupported' }); return; }
      let done = false;
      const finish = (v) => { if (!done) { done = true; resolve(v); } };
      const ok = (p) => {
        const acc = typeof p.coords.accuracy === 'number' && p.coords.accuracy > 0 ? p.coords.accuracy : 50;
        lastFix = { lat: p.coords.latitude, lng: p.coords.longitude, acc, at: Date.now() };
        finish(lastFix);
      };
      const started = Date.now();
      // Refused faster than a person can tap "Don't Allow": the phone or browser settings block location.
      const fail = (e) => finish({ error: e && e.code === 1 ? 'denied' : 'unavailable', blocked: !!(e && e.code === 1 && Date.now() - started < 900) });
      navigator.geolocation.getCurrentPosition(ok, (e) => {
        if (e && e.code === 1) { fail(e); return; }
        navigator.geolocation.getCurrentPosition(ok, fail, { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
      }, { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 });
      setTimeout(() => finish({ error: 'unavailable' }), 60000); // the permission prompt was left open
    });
  }
  function scanPosition() {
    const fix = locate().then((p) => (p && p.lat != null ? { lat: p.lat, lng: p.lng } : null));
    return Promise.race([fix, new Promise((r) => setTimeout(() => r(null), 15000))]);
  }

  // "Let staff greet you by name?" (Dec 26, 2026): asked once, after a check-in at a business that uses Who's here on its
  // BarChata Register. Until they say yes, staff only see that someone checked in. It stays here as a switch.
  async function askGreet(v) {
    const act = document.getElementById('vzAction');
    if (!act) return;
    const call = (set) => sb.rpc('checkin_greet', set == null ? { p_venue: v.id } : { p_venue: v.id, p_set: set });
    const { data } = await call(null).then((x) => x, () => ({ data: null }));
    if (!data || !data.on || !act.isConnected) return;
    const box = document.createElement('div');
    box.className = 'vz-greet';
    act.appendChild(box);
    const save = async (on) => {
      box.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      const r = await call(on).then((x) => x, () => ({ error: true }));
      if (r.error || !r.data) { toast('That didn\u2019t save. Try again.'); box.querySelectorAll('button').forEach((b) => { b.disabled = false; }); return; }
      paint(r.data.greet);
    };
    const paint = (greet) => {
      box.innerHTML = greet == null
        ? '<h2>Let staff greet you by name?</h2><p>Staff here would see your name, visits, Hearts and usual order. If not, they only see that someone checked in.</p>' +
          '<div class="vz-greet-b"><button class="cz-cta" type="button" data-g="1">Yes, greet me</button><button class="cz-ghost" type="button" data-g="0">Not now</button></div>'
        : '<button type="button" class="vz-switch" role="switch" aria-checked="' + (greet ? 'true' : 'false') + '" data-g="' + (greet ? '0' : '1') + '"><span class="vz-main"><span class="vz-t">Let staff greet me by name</span><span class="vz-s">' +
          (greet ? 'Staff see your name, visits, Hearts and usual order.' : 'Staff only see that someone checked in.') + '</span></span><i aria-hidden="true"></i></button>';
      box.querySelectorAll('[data-g]').forEach((b) => { b.onclick = () => save(b.dataset.g === '1'); });
    };
    paint(data.greet);
  }

  async function checkIn(code) {
    const pos = await scanPosition();
    for (const form of codeForms(code)) {
      const { data, error } = await sb.rpc('verify_checkin_qr', { p_qr: form, p_lat: pos ? pos.lat : null, p_lng: pos ? pos.lng : null });
      if (error) throw error;
      if ((data && data.ok) || (data && data.error !== 'qr_not_recognised')) return data;
    }
    return { ok: false, error: 'qr_not_recognised' };
  }

  // ------------------------------------------------------------------ join our rewards (arena-play edge function)
  async function callPlay(action, body) {
    const { data: { session } } = await sb.auth.getSession();
    const res = await fetch(cfg.url + '/functions/v1/arena-play', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: cfg.anonKey, Authorization: 'Bearer ' + (session ? session.access_token : cfg.anonKey) },
      body: JSON.stringify(Object.assign({ action }, body || {})),
    });
    let data = null;
    try { data = await res.json(); } catch (e) { /* empty */ }
    return { status: res.status, data: data || {} };
  }
  const fmt = (n) => Number(n || 0).toLocaleString();
  const joinState = { code: null, st: null, signedIn: false, busy: false, draft: { name: '', contact: '', marketing: false } };

  async function loadScanJoin(code, signedIn) {
    joinState.code = code; joinState.signedIn = signedIn; joinState.st = null;
    try {
      const r = await callPlay('join_offer', { source: 'checkin', scan_code: code });
      if (r.status === 200 && joinState.code === code) {
        joinState.st = r.data;
        // A quick join on this phone (no account): show the code again after a reload.
        const v = r.data && r.data.venue;
        if (v && !r.data.joined && !signedIn) {
          try { const saved = JSON.parse(localStorage.getItem('bc_join_' + v.id) || 'null'); if (saved && saved.code) { joinState.st = Object.assign({}, r.data, { joined: saved, eligible: false }); } } catch (e) { /* none saved */ }
        }
        fillScanJoin();
      }
    } catch (e) { /* no offer card when offline */ }
  }

  function scanJoinHtml() {
    const j = joinState.st, o = j && j.offer, v = (j && j.venue) || {};
    const vname = esc(v.name || 'this business');
    if (j && j.joined) {
      const jn = j.joined;
      const until = jn.expires_at ? new Date(jn.expires_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';
      const state = jn.status === 'redeemed' ? '<p class="join-state">✓ Used. Thanks for joining!</p>'
        : jn.status === 'expired' ? '<p class="join-state">This code has expired.</p>'
        : '<p class="muted">Show us this code</p><div class="join-code">' + esc(jn.code || '') + '</div><p class="muted">Valid until ' + esc(until) + '. Take a screenshot to keep it.</p>';
      let hearts = '';
      if (jn.hearts_bonus > 0 && !jn.account) hearts = '<p class="sub">+' + fmt(jn.hearts_bonus) + ' Hearts are waiting. Join BarChata free with the same email to collect them.</p>';
      else if (jn.hearts_paid > 0) hearts = '<p class="sub">+' + fmt(jn.hearts_paid) + ' Hearts were added to your Hearts at ' + vname + '.</p>';
      return '<div class="card join-card join-done"><p class="join-eyebrow">Welcome to ' + vname + ' rewards</p><div class="join-offer">' + esc(jn.offer || '') + '</div>' + state + hearts + '</div>';
    }
    if (!o || !j.eligible) return '';
    const head = '<p class="join-eyebrow">Join ' + vname + ' rewards</p><div class="join-offer">' + esc(o.offer) + '</div>' +
      (o.bonus_hearts > 0 ? '<span class="join-hearts">+' + fmt(o.bonus_hearts) + ' Hearts' + (joinState.signedIn ? '' : ' with a free account') + '</span>' : '');
    const consent = '<p class="muted">Joining shares your name and ' + (joinState.signedIn ? 'contact' : 'email or number') + ' with ' + vname + '.' + (o.fine_print ? ' ' + esc(o.fine_print) : '') + '</p>';
    const mk = '<label class="check"><input type="checkbox" id="joinMk"' + (joinState.draft.marketing ? ' checked' : '') + '><span>Send me offers from ' + vname + ' (optional)</span></label>';
    if (joinState.signedIn) {
      return '<div class="card join-card">' + head + mk + '<button class="btn" type="button" id="joinGo"' + (joinState.busy ? ' disabled' : '') + '>Join free</button>' + consent + '</div>';
    }
    return '<div class="card join-card">' + head +
      '<form id="joinForm" class="stack" novalidate>' +
      '<div class="field"><label for="joinName">Your name</label><input id="joinName" maxlength="60" autocomplete="name" placeholder="First and last name"></div>' +
      '<div class="field"><label for="joinContact">Email or mobile number</label><input id="joinContact" maxlength="254" autocomplete="email" inputmode="email" placeholder="you@email.com or 416 555 0199"></div>' +
      mk + '<button class="btn" id="joinGo"' + (joinState.busy ? ' disabled' : '') + '>Join and get my code</button>' + consent +
      '<p class="muted">No app needed. Have a BarChata account? Sign in below instead' + (o.bonus_hearts > 0 ? ' to also get your Hearts' : '') + '.</p></form></div>';
  }

  function fillScanJoin() {
    const slot = document.getElementById('joinSlot');
    if (!slot) return;
    slot.innerHTML = scanJoinHtml();
    const d = joinState.draft;
    const nm = document.getElementById('joinName'), ct = document.getElementById('joinContact'), mk = document.getElementById('joinMk');
    if (nm) { nm.value = d.name; nm.oninput = () => { d.name = nm.value; }; }
    if (ct) { ct.value = d.contact; ct.oninput = () => { d.contact = ct.value; }; }
    if (mk) mk.onchange = () => { d.marketing = mk.checked; };
    const form = document.getElementById('joinForm');
    if (form) form.onsubmit = (e) => { e.preventDefault(); scanJoinNow(); };
    else { const go = document.getElementById('joinGo'); if (go) go.onclick = scanJoinNow; }
  }

  async function scanJoinNow() {
    if (joinState.busy || !joinState.code) return;
    const d = joinState.draft;
    if (!joinState.signedIn) {
      if (d.name.trim().length < 2) { toast('Type your name.'); return; }
      if (d.contact.trim().length < 5) { toast('Add your email or mobile number.'); return; }
    }
    joinState.busy = true; fillScanJoin();
    try {
      const body = { source: 'checkin', scan_code: joinState.code, marketing: d.marketing };
      if (!joinState.signedIn) { body.name = d.name.trim(); body.contact = d.contact.trim(); }
      const r = await callPlay('join_rewards', body);
      if (r.status === 200 && r.data && (r.data.joined || r.data.already_member)) {
        joinState.st = r.data;
        if (r.data.joined && r.data.venue && !joinState.signedIn) { try { localStorage.setItem('bc_join_' + r.data.venue.id, JSON.stringify(r.data.joined)); } catch (e) { /* private mode */ } }
        if (r.data.already_member) toast('You’re already a member here.');
      } else {
        toast((r.data && r.data.error) || 'Could not join. Try again.');
      }
    } catch (e) { toast('No internet connection. Try again.'); }
    joinState.busy = false; fillScanJoin();
  }

  // Signed in: link any quick joins made with this (confirmed) email and add their bonus Hearts. Once per visit.
  async function claimJoins() {
    try {
      if (sessionStorage.getItem('bc_join_claimed')) return;
      sessionStorage.setItem('bc_join_claimed', '1');
    } catch (e) { /* private mode: try anyway */ }
    try {
      const r = await callPlay('claim', {});
      if (r.status === 200 && Number(r.data.join_hearts || 0) > 0) toast('+' + fmt(r.data.join_hearts) + ' welcome Hearts were added to your account!');
    } catch (e) { /* try again next visit */ }
  }

  // ------------------------------------------------------------------ what the business offers (Nov 23, 2026)
  // On the check-in page: Rewards (with the member's Hearts there), Wi-Fi and Menu, each only when the business has it
  // and has it switched on (venue_features: hearts_loyalty, wifi_access, menu; no row = on). Every part loads on its own
  // and just stays hidden if it can't load, so the check-in never waits for these or breaks because of them.
  // rewards.venue_id is the OWNER's profile id; place_ids (null = all the owner's places) says where a reward shows.
  // The Wi-Fi password comes only from get_venue_wifi: staff, or a member who checked in here in the last 8 hours.
  const CURRENCY = { canada: ['CAD', 'en-CA'], ca: ['CAD', 'en-CA'], 'united states': ['USD', 'en-US'], usa: ['USD', 'en-US'], us: ['USD', 'en-US'],
    brazil: ['BRL', 'pt-BR'], brasil: ['BRL', 'pt-BR'], br: ['BRL', 'pt-BR'], 'united kingdom': ['GBP', 'en-GB'], uk: ['GBP', 'en-GB'],
    mexico: ['MXN', 'es-MX'], philippines: ['PHP', 'en-PH'] };
  function money(n, country) {
    const x = Number(n);
    if (n == null || n === '' || !isFinite(x)) return '';
    const c = CURRENCY[String(country || '').trim().toLowerCase()];
    try { if (c) return new Intl.NumberFormat(c[1], { style: 'currency', currency: c[0] }).format(x); } catch (e) { /* old browser */ }
    return '$' + x.toFixed(2);
  }
  const shortDate = (d) => { try { return new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); } catch (e) { return ''; } };
  const ext = { v: null, opts: {}, feat: null, menu: null, rewards: null, loyalty: false, wifi: null, hearts: null, busy: false,
    specials: null, events: null, live: null, join: null, rated: null, wallet: null, walletBusy: false };

  async function loadExtras(v, opts) {
    Object.assign(ext, { v, opts: opts || {}, feat: null, menu: null, rewards: null, loyalty: false, wifi: null, hearts: null, busy: false,
      specials: null, events: null, live: null, join: null, rated: ext.v && ext.v.id === v.id ? ext.rated : null });
    const mine = v.id;
    const get = (q) => Promise.resolve(q).then((r) => (r && !r.error ? r.data : null), () => null);
    const o = ext.opts;
    // These four load on their own (a slow one never holds up the rest).
    get(sb.from('venue_specials').select('*').eq('venue_id', v.id).eq('is_active', true).limit(12))
      .then((rows) => {
        if (!ext.v || ext.v.id !== mine) return;
        const now = Date.now(), z = zonedNow(v.timezone);
        // On now first, then later today, then the next days; each labelled (Now · until 7 PM / Today from 4 PM / Wednesdays).
        ext.specials = (rows || []).filter((r) => r.title && (!r.valid_from || new Date(r.valid_from).getTime() <= now) && (!r.valid_until || new Date(r.valid_until).getTime() > now))
          .map((r) => Object.assign({}, r, { st: specialState(r, z) }))
          .sort((a, b) => a.st.rank - b.st.rank).slice(0, 4);
        paintExtras();
      });
    if (v.owner_id) {
      get(sb.from('events').select('id, title, starts_at, ends_at, is_free, ticket_price, price, ticket_url, venue_name, lat, lng')
        .eq('created_by', v.owner_id).eq('active', true)
        .gte('starts_at', new Date(Date.now() - 6 * 3600000).toISOString()).lte('starts_at', new Date(Date.now() + 21 * 86400000).toISOString())
        .order('starts_at').limit(20))
        .then((rows) => {
          if (!ext.v || ext.v.id !== mine) return;
          // Owners with several places: keep the events at this place (same name, or within 250 m).
          const here = (e) => norm(e.venue_name) === norm(v.name) ||
            (e.lat != null && e.lng != null && v.lat != null && v.lng != null && metres({ lat: Number(e.lat), lng: Number(e.lng) }, { lat: Number(v.lat), lng: Number(v.lng) }) <= 250);
          const now = Date.now();
          ext.events = (rows || []).filter((e) => here(e) && new Date(e.ends_at || new Date(e.starts_at).getTime() + 6 * 3600000).getTime() > now).slice(0, 3);
          paintExtras();
        });
    }
    if (o.signedIn) walletStatus().then((w) => { if (ext.v && ext.v.id === mine) { ext.wallet = w; paintExtras(); } });
    get(sb.rpc('bartv_live', { p_venue: v.id })).then(async (rows) => {
      if (!ext.v || ext.v.id !== mine) return;
      const live = (rows || []).find((r) => r.what && r.what !== 'screens') || null;
      ext.live = live;
      paintExtras();
      // Play now: the code to play comes back only for a member with a confirmed check-in here in the last 6 hours.
      if (live && o.signedIn) {
        try {
          const { data: { session } } = await sb.auth.getSession();
          const res = await fetch(cfg.url + '/functions/v1/arena-screen', {
            method: 'POST', headers: { 'Content-Type': 'application/json', apikey: cfg.anonKey, Authorization: 'Bearer ' + (session ? session.access_token : cfg.anonKey) },
            body: JSON.stringify({ action: 'watch', venue_id: v.id }),
          });
          const d = res.ok ? await res.json() : null;
          if (ext.v && ext.v.id === mine && d && d.join && d.join.url) { ext.join = d.join; paintExtras(); }
        } catch (e) { /* the card still shows: scan the code on the TV */ }
      }
    });
    const [feat, cats, items, rewards, wifi, member] = await Promise.all([
      get(sb.from('venue_features').select('feature, is_enabled').eq('venue_id', v.id).in('feature', ['menu', 'wifi_access', 'hearts_loyalty'])),
      get(sb.from('menu_categories').select('id, name, sort_order, is_active').eq('venue_id', v.id).order('sort_order').limit(100)),
      get(sb.from('menu_items').select('id, category_id, name, description, price, image_url, is_available, is_featured, sort_order').eq('venue_id', v.id).order('sort_order').limit(400)),
      v.owner_id ? get(sb.from('rewards').select('id, title, description, hearts_cost, quantity_available, quantity_redeemed, expires_at, place_ids').eq('venue_id', v.owner_id).eq('active', true).order('hearts_cost').limit(60)) : null,
      o.signedIn ? get(sb.rpc('get_venue_wifi', { p_venue_id: v.id })) : null,
      o.uid ? get(sb.from('members').select('hearts').eq('venue_id', v.id).eq('profile_id', o.uid).maybeSingle()) : null,
    ]);
    if (!ext.v || ext.v.id !== mine) return; // moved to another place meanwhile
    ext.feat = feat || [];
    const on = (f) => !ext.feat.some((r) => r.feature === f && r.is_enabled === false);
    // Menu: active categories in order, available items; items without a (live) category go under "More".
    if (on('menu') && items && items.length) {
      const live = (cats || []).filter((c) => c.is_active !== false);
      const byCat = {};
      const offCats = (cats || []).filter((c) => c.is_active === false).map((c) => c.id); // the business hid these
      items.filter((i) => i.is_available !== false && i.name && offCats.indexOf(i.category_id) < 0).forEach((i) => {
        const k = live.some((c) => c.id === i.category_id) ? i.category_id : '_more';
        (byCat[k] = byCat[k] || []).push(i);
      });
      const groups = live.filter((c) => byCat[c.id]).map((c) => ({ name: c.name, items: byCat[c.id] }));
      if (byCat._more) groups.push({ name: groups.length ? 'More' : 'Menu', items: byCat._more });
      ext.menu = groups.length ? groups : null;
    }
    // Rewards: still running, shown at this place, not sold out; identical copies shown once.
    if (on('hearts_loyalty') && rewards) {
      const now = Date.now(), seen = {};
      ext.rewards = rewards.filter((r) => (!r.expires_at || new Date(r.expires_at).getTime() > now)
          && (!r.place_ids || !r.place_ids.length || r.place_ids.indexOf(v.id) >= 0)
          && (r.quantity_available == null || Number(r.quantity_redeemed || 0) < Number(r.quantity_available)))
        .filter((r) => { const k = [r.title, r.hearts_cost, r.description || ''].join('|').toLowerCase(); if (seen[k]) return false; seen[k] = 1; return true; });
      ext.loyalty = true;
    }
    if (on('wifi_access')) ext.wifi = wifi || (v.wifi_ssid ? { ssid: v.wifi_ssid, unknown: true } : null);
    ext.hearts = member ? Number(member.hearts || 0) : (o.uid ? 0 : null);
    paintExtras();
  }

  // Specials schedule (Nov 23, 2026): days (0 = Sunday) and hours in the business's time zone, set in Biz. A special
  // with no schedule runs every day, all day, unless its name says a day ("Wing Wednesday").
  const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  function specialDay(sp) {
    const t = norm((sp.title || '') + ' ' + (sp.description || ''));
    const hit = DAYS.filter((d) => t.includes(d));
    return hit.length === 1 ? DAYS.indexOf(hit[0]) : -1;
  }
  const dayName = (i) => { try { const d = new Date(); d.setDate(d.getDate() + ((i - d.getDay() + 7) % 7)); return d.toLocaleDateString(undefined, { weekday: 'long' }) + 's'; } catch (e) { return ''; } };
  const dayShort = (i) => { try { const d = new Date(); d.setDate(d.getDate() + ((i - d.getDay() + 7) % 7)); return d.toLocaleDateString(undefined, { weekday: 'short' }); } catch (e) { return ''; } };
  function zonedNow(tz) {
    try {
      const f = new Intl.DateTimeFormat('en-US', { timeZone: tz || undefined, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
      const p = {}; f.formatToParts(new Date()).forEach((x) => { p[x.type] = x.value; });
      const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday);
      if (day >= 0) return { day, mins: (Number(p.hour) % 24) * 60 + Number(p.minute) };
    } catch (e) { /* unknown time zone: use the phone's */ }
    const d = new Date();
    return { day: d.getDay(), mins: d.getHours() * 60 + d.getMinutes() };
  }
  const toMins = (t) => { const m = /^(\d{1,2}):(\d{2})/.exec(String(t || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
  const minsText = (m) => { try { return new Date(2000, 0, 1, Math.floor(m / 60) % 24, m % 60).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }).replace(':00', ''); } catch (e) { return ''; } };
  // { rank, label, on }: rank orders the list (on now first); label says when; on = running right now.
  function specialState(sp, z) {
    let days = Array.isArray(sp.days) && sp.days.length ? sp.days.map(Number) : null;
    const s = toMins(sp.time_start), e = toMins(sp.time_end);
    const scheduled = !!days || s != null;
    if (!days) { const named = specialDay(sp); if (named >= 0) days = [named]; }
    const runs = (d) => !days || days.indexOf(d) >= 0;
    const yday = (z.day + 6) % 7;
    const single = days && days.length === 1;
    if (s == null || e == null) {
      if (runs(z.day)) return { rank: days ? -1 : 0, on: true, label: days ? 'Today' : '' };
    } else if (e > s) {
      if (runs(z.day) && z.mins >= s && z.mins < e) return { rank: -1, on: true, label: 'Now · until ' + minsText(e) };
      if (runs(z.day) && z.mins < s) return { rank: 1, on: false, label: 'Today from ' + minsText(s) };
    } else {
      if (runs(z.day) && z.mins >= s) return { rank: -1, on: true, label: 'Now · until ' + minsText(e) };
      if (runs(yday) && z.mins < e) return { rank: -1, on: true, label: 'Now · until ' + minsText(e) };
      if (runs(z.day)) return { rank: 1, on: false, label: 'Tonight from ' + minsText(s) };
    }
    let k = 1; while (k < 7 && !runs((z.day + k) % 7)) k++;
    const next = (z.day + k) % 7;
    const at = s != null ? ' ' + minsText(s) : '';
    return { rank: 1 + k, on: false, label: single ? dayName(next) : (k === 1 ? 'Tomorrow' : dayShort(next)) + at, later: true, scheduled };
  }

  // Sections in the order that suits the time of day: dinner (Sip first), evening (what's live first), late (getting
  // home first). Only sections the business has are shown.
  function sectionOrder() {
    const h = new Date().getHours();
    if (h >= 23 || h < 5) return ['live', 'home', 'rewards', 'wifi', 'specials', 'menu', 'events'];
    if (h >= 17) return ['live', 'specials', 'rewards', 'menu', 'wifi', 'events', 'home'];
    return ['specials', 'menu', 'live', 'rewards', 'wifi', 'events', 'home'];
  }
  const timeShort = (d) => { try { return new Date(d).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); } catch (e) { return ''; } };
  function untilLine(d) {
    if (!d) return '';
    const t = new Date(d), now = new Date();
    const sameDay = t.toDateString() === now.toDateString();
    return 'Until ' + (sameDay ? timeShort(t) : shortDate(t));
  }
  function eventWhen(e) {
    const t = new Date(e.starts_at), now = new Date();
    if (t.getTime() <= now.getTime()) return 'On now';
    const tomorrow = new Date(now); tomorrow.setDate(now.getDate() + 1);
    const day = t.toDateString() === now.toDateString() ? 'Tonight' : t.toDateString() === tomorrow.toDateString() ? 'Tomorrow'
      : t.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    return day + ' · ' + timeShort(t);
  }
  const tvIcon = () => '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8M12 17v4"/></svg>';
  const tagIcon = () => '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/></svg>';
  const calIcon = () => '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg>';
  const carIcon = () => '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 17h14M6 17v2M18 17v2M4 13l2-5a2 2 0 0 1 1.9-1.4h8.2A2 2 0 0 1 18 8l2 5v4H4z"/><circle cx="8" cy="14" r="1"/><circle cx="16" cy="14" r="1"/></svg>';
  const starPath = 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z';

  // Wallet card (Nov 23, 2026): the member's rewards card for this business in Apple Wallet or Google Wallet
  // (edge function wallet-pass). Buttons show only once that wallet is set up.
  let walletState = null;
  function walletStatus() {
    if (!walletState) {
      // Sends the member's session when there is one: while Google Wallet is in Google's demo mode, only BarChata admins see its button.
      walletState = sb.auth.getSession().catch(() => ({ data: {} })).then(({ data }) => {
        const token = (data && data.session && data.session.access_token) || cfg.anonKey;
        return fetch(cfg.url + '/functions/v1/wallet-pass', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: cfg.anonKey, Authorization: 'Bearer ' + token }, body: JSON.stringify({ action: 'status' }) });
      }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    }
    return walletState;
  }
  const appleDevice = () => isIOS() || (/Macintosh/.test(navigator.userAgent) && /Safari/.test(navigator.userAgent) && !/Chrome|Chromium|Edg|Firefox/.test(navigator.userAgent));
  // A Mac can't hold Wallet cards (it only shows a preview), so Macs get a pointer to the phone instead of the button.
  // iPads report a Mac browser but have touch, so they keep the button.
  const onMac = () => !isIOS() && /Macintosh/.test(navigator.userAgent) && !(navigator.maxTouchPoints > 1);
  function walletRow() {
    const w = ext.wallet;
    if (!w || !ext.opts.signedIn) return '';
    if (onMac() && w.google_test) {
      // Admin testing Google Wallet (demo mode) from a Mac: the Google card can be checked in a Mac browser.
      return '<div class="vz-row"><span class="vz-main"><span class="vz-t">Your card in Wallet</span><span class="vz-s">Google Wallet test (admins only until Google approves).</span></span><button type="button" class="vz-wallet" data-wallet="google"' + (ext.walletBusy ? ' disabled' : '') + '>Add to Google Wallet</button></div>';
    }
    if (onMac() && (w.apple || w.google)) {
      return '<div class="vz-row"><span class="vz-main"><span class="vz-t">Your card in Wallet</span><span class="vz-s">Open this page on your ' + (w.apple ? 'iPhone' : 'phone') + ' to add your card to Wallet.</span></span></div>';
    }
    const apple = w.apple && appleDevice(), google = w.google && !appleDevice();
    if (!apple && !google) return '';
    const btn = apple
      ? '<button type="button" class="vz-wallet" data-wallet="apple"' + (ext.walletBusy ? ' disabled' : '') + '>Add to Apple Wallet</button>'
      : '<button type="button" class="vz-wallet" data-wallet="google"' + (ext.walletBusy ? ' disabled' : '') + '>Add to Google Wallet</button>';
    return '<div class="vz-row"><span class="vz-main"><span class="vz-t">Your card in Wallet</span><span class="vz-s">Hearts and rewards on your phone, and a reminder when you’re here.</span></span>' + btn + '</div>';
  }
  const phoneLook = () => 'light'; // every BarChata site starts light (Dec 24, 2026)
  async function addToWallet(kind) {
    if (ext.walletBusy || !ext.v) return;
    ext.walletBusy = true; paintExtras();
    try {
      const { data: { session } } = await sb.auth.getSession();
      if (!session) throw new Error('Sign in to add your card.');
      const r = await fetch(cfg.url + '/functions/v1/wallet-pass', {
        method: 'POST', headers: { 'Content-Type': 'application/json', apikey: cfg.anonKey, Authorization: 'Bearer ' + session.access_token },
        // The card is made in the phone's light/dark look at this moment (Wallet cards keep one look).
        body: JSON.stringify({ action: kind === 'apple' ? 'apple_link' : 'google_link', venue_id: ext.v.id, theme: lookNow() }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.url) throw new Error(d.error || 'Could not make your card. Try again.');
      if (kind === 'apple') location.href = d.url; else window.open(d.url, '_blank', 'noopener');
    } catch (e) { toast(e.message || 'Could not make your card. Try again.'); }
    ext.walletBusy = false; paintExtras();
  }

  function rideLinks(v) {
    if (v.lat == null || v.lng == null) return '';
    const lat = Number(v.lat), lng = Number(v.lng);
    const e = encodeURIComponent;
    // Pickup = this place; the guest picks where they're going in the ride app.
    const uber = 'https://m.uber.com/ul/?action=setPickup&' + e('pickup[latitude]') + '=' + lat + '&' + e('pickup[longitude]') + '=' + lng +
      '&' + e('pickup[nickname]') + '=' + e(v.name || '') + '&' + e('pickup[formatted_address]') + '=' + e(placeLine(v));
    const lyft = 'https://lyft.com/ride?id=lyft&' + e('pickup[latitude]') + '=' + lat + '&' + e('pickup[longitude]') + '=' + lng;
    return '<div class="vz-ride"><a class="cz-pill" href="' + esc(uber) + '" target="_blank" rel="noopener">Uber</a>' +
      '<a class="cz-pill" href="' + esc(lyft) + '" target="_blank" rel="noopener">Lyft</a></div>';
  }

  function paintExtras() {
    const slot = document.getElementById('extras');
    if (!slot || !ext.v) return;
    const v = ext.v, o = ext.opts, part = {};

    // SPARK: live on BarTV
    const L = ext.live;
    if (L) {
      const what = { game: 'Trivia is on', callit: 'Call It is on', giveaway: 'Giveaway now', draw: 'Free draw now' }[L.what] || 'Live on BarTV';
      const sub = L.title ? esc(L.title) : 'Play on your phone. No app needed.';
      let act;
      if (ext.join) act = '<a class="cz-pill on" href="' + esc(ext.join.url) + '">Play now</a>';
      else if (o.signedIn && !o.checkedIn) act = '<button type="button" class="cz-pill on" data-checkin>Check in to play</button>';
      else if (!o.signedIn) act = '<button type="button" class="cz-pill on" data-go="/join">Join free to play</button>';
      else act = '<span class="vz-hint">Scan the code on the TV to play</span>';
      part.live = '<div class="vz-card vz-live"><div class="vz-ic">' + tvIcon() + '</div><div class="vz-main"><p class="vz-t">' + what + '</p><p class="vz-s">' + sub + '</p>' +
        '<div class="vz-acts">' + act + '<a class="cz-pill" href="https://biz.barchata.com/tv?watch=' + esc(v.id) + '" target="_blank" rel="noopener">Watch</a></div></div></div>';
    }

    // SIP: specials running now
    if (ext.specials && ext.specials.length) {
      part.specials = '<p class="cz-sec">Specials</p><div class="cz-group">' + ext.specials.map((sp) => {
        const st = sp.st || { rank: 0, on: true, label: '' };
        const when = st.label || (sp.valid_until ? untilLine(sp.valid_until) : '');
        return '<div class="vz-row' + (st.later ? ' vz-later' : '') + '"><span class="vz-ic sm">' + tagIcon() + '</span><span class="vz-main"><span class="vz-t">' + esc(sp.title) + '</span>' +
          (sp.description ? '<span class="vz-s">' + esc(sp.description) + '</span>' : '') + '</span>' +
          (when ? '<span class="vz-when' + (st.on && st.label ? ' on' : '') + '">' + esc(when) + '</span>' : '') + '</div>';
      }).join('') + '</div>';
    }

    // SCAN: Hearts, progress to the next reward, rewards
    if (ext.loyalty) {
      const mine = ext.hearts;
      const list = ext.rewards || [];
      let progress = '';
      if (mine != null && list.length) {
        const next = list.filter((r) => Number(r.hearts_cost || 0) > mine).sort((a, b) => a.hearts_cost - b.hearts_cost)[0];
        const ready = list.filter((r) => Number(r.hearts_cost || 0) <= mine).length;
        if (next) {
          const pct = Math.max(4, Math.min(100, Math.round(mine / Number(next.hearts_cost) * 100)));
          progress = '<div class="vz-prog"><div class="vz-prog-top"><span>' + fmt(Number(next.hearts_cost) - mine) + ' Hearts to <b>' + esc(next.title) + '</b></span></div>' +
            '<div class="vz-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><span style="width:' + pct + '%"></span></div>' +
            (ready ? '<p class="vz-s">' + ready + ' reward' + (ready === 1 ? '' : 's') + ' ready to redeem now</p>' : '') + '</div>';
        } else if (ready) {
          progress = '<div class="vz-prog"><p class="vz-t">You can redeem ' + (ready === 1 ? 'a reward' : 'any reward') + ' here</p></div>';
        }
      }
      const rows = list.map((r) => {
        const cost = Number(r.hearts_cost || 0);
        const left = r.quantity_available != null ? Math.max(0, Number(r.quantity_available) - Number(r.quantity_redeemed || 0)) : null;
        const meta = [left != null ? left + ' left' : '', r.expires_at ? 'until ' + shortDate(r.expires_at) : ''].filter(Boolean).join(' · ');
        let act = '';
        if (o.signedIn && mine != null) {
          act = mine >= cost
            ? '<button class="cz-pill on" type="button" data-redeem="' + esc(r.id) + '"' + (ext.busy ? ' disabled' : '') + '>Redeem</button>'
            : '<span class="vz-hint">' + fmt(cost - mine) + ' more</span>';
        }
        return '<div class="vz-row"><span class="vz-main"><span class="vz-t">' + esc(r.title) + '</span>' +
          (r.description ? '<span class="vz-s">' + esc(r.description) + '</span>' : '') + (meta ? '<span class="vz-s">' + esc(meta) + '</span>' : '') +
          '</span><span class="vz-side"><span class="vz-cost">' + fmt(cost) + ' Hearts</span>' + act + '</span></div>';
      }).join('');
      const head = '<div class="vz-sechead"><p class="cz-sec">Rewards</p>' + (mine != null ? '<span class="vz-hearts">' + fmt(mine) + ' Hearts here</span>' : '') + '</div>';
      const intro = !o.signedIn ? '<p class="vz-note">Join free to earn Hearts every visit to ' + esc(v.name) + ', then trade them for rewards.</p>' : '';
      const wrow = walletRow();
      part.rewards = head + intro + (progress || rows || wrow ? '<div class="cz-group">' + progress + rows + wrow + '</div>' : (o.signedIn ? '<p class="vz-note">Earn Hearts every time you check in here.</p>' : ''));
    }

    // SIP: Wi-Fi
    const w = ext.wifi;
    if (w && (w.ssid || w.password)) {
      let body;
      if (w.password) {
        body = '<div class="vz-row"><span class="vz-main"><span class="vz-s">Password</span><span class="wifi-pw">' + esc(w.password) + '</span></span>' +
          '<span class="vz-side"><button class="cz-pill" type="button" data-copy="' + esc(w.password) + '">Copy</button></span></div>';
      } else if (w.unknown) {
        body = '<div class="vz-row"><span class="vz-s">Join free and check in to get the password.</span></div>';
      } else if (w.has_password === false) {
        body = '<div class="vz-row"><span class="vz-s">No password needed.</span></div>';
      } else {
        body = '<div class="vz-row"><span class="vz-s">' + (o.checkedIn ? 'The password shows here once your check-in is confirmed at ' + esc(v.name) + '.' : 'Check in to see the password.') + '</span></div>';
      }
      part.wifi = '<p class="cz-sec">Wi-Fi</p><div class="cz-group">' +
        (w.ssid ? '<div class="vz-row"><span class="vz-main"><span class="vz-s">Network</span><span class="vz-t">' + esc(w.ssid) + '</span></span></div>' : '') + body + '</div>';
    }

    // SIP: menu
    if (ext.menu) {
      const groups = ext.menu.map((g, i) => '<details class="mgroup"' + (i === 0 ? ' open' : '') + '><summary>' + esc(g.name) + '<span class="muted">' + g.items.length + '</span></summary>' +
        g.items.map((it) => '<div class="mitem">' + (it.image_url ? '<img src="' + esc(it.image_url) + '" alt="" loading="lazy">' : '') +
          '<div class="xmain"><div class="t">' + esc(it.name) + (it.is_featured ? ' <span class="pill">Popular</span>' : '') + '</div>' +
          (it.description ? '<div class="muted">' + esc(it.description) + '</div>' : '') + '</div>' +
          (money(it.price, v.country) ? '<div class="price">' + esc(money(it.price, v.country)) + '</div>' : '') + '</div>').join('') + '</details>').join('');
      part.menu = '<p class="cz-sec">Menu</p><div class="cz-group vz-menu">' + groups + '</div>';
    }

    // SPARK: coming up
    if (ext.events && ext.events.length) {
      part.events = '<p class="cz-sec">Coming up</p><div class="cz-group">' + ext.events.map((ev) => {
        const price = ev.is_free ? 'Free' : (money(ev.ticket_price != null ? ev.ticket_price : ev.price, v.country) || '');
        return '<div class="vz-row"><span class="vz-ic sm">' + calIcon() + '</span><span class="vz-main"><span class="vz-t">' + esc(ev.title) + '</span>' +
          '<span class="vz-s">' + esc(eventWhen(ev)) + (price ? ' · ' + esc(price) : '') + '</span></span>' +
          (ev.ticket_url && /^https:\/\//i.test(ev.ticket_url) ? '<span class="vz-side"><a class="cz-pill" href="' + esc(ev.ticket_url) + '" target="_blank" rel="noopener">Tickets</a></span>' : '') + '</div>';
      }).join('') + '</div>';
    }

    // End of the night: a ride home, and how was tonight (members who checked in here now)
    const ride = rideLinks(v);
    let rate = '';
    if (o.signedIn && o.checkedIn) {
      const r = ext.rated;
      rate = '<div class="vz-row vz-rate"><span class="vz-main"><span class="vz-t">' + (r ? 'Thanks for rating ' + esc(v.name) : 'How was tonight?') + '</span>' +
        '<span class="vz-stars" role="group" aria-label="Rate ' + esc(v.name) + '">' + [1, 2, 3, 4, 5].map((n) =>
          '<button type="button" class="vz-star' + (r && n <= r ? ' on' : '') + '" data-rate="' + n + '" aria-label="' + n + ' star' + (n > 1 ? 's' : '') + '">' +
          '<svg width="30" height="30" viewBox="0 0 24 24" aria-hidden="true"><path d="' + starPath + '"/></svg></button>').join('') + '</span></span></div>';
    }
    if (ride || rate) {
      part.home = '<p class="cz-sec">Heading home?</p><div class="cz-group">' +
        (ride ? '<div class="vz-row"><span class="vz-ic sm">' + carIcon() + '</span><span class="vz-main"><span class="vz-t">Get a ride</span><span class="vz-s">Pickup at ' + esc(v.name) + '</span></span>' + ride + '</div>' : '') +
        rate + '</div>';
    }

    slot.innerHTML = sectionOrder().map((k) => part[k] || '').join('');
    slot.querySelectorAll('[data-copy]').forEach((b) => { b.onclick = async () => {
      try { await navigator.clipboard.writeText(b.dataset.copy); toast('Copied'); } catch (e) { toast('Press and hold the password to copy it.'); }
    }; });
    slot.querySelectorAll('[data-redeem]').forEach((b) => { b.onclick = () => askRedeem(b.dataset.redeem); });
    slot.querySelectorAll('[data-checkin]').forEach((b) => { b.onclick = () => { const c = document.getElementById('doCheckin'); if (c) { c.scrollIntoView({ behavior: 'smooth', block: 'center' }); c.click(); } }; });
    slot.querySelectorAll('[data-rate]').forEach((b) => { b.onclick = () => rateTonight(Number(b.dataset.rate)); });
    slot.querySelectorAll('[data-wallet]').forEach((b) => { b.onclick = () => addToWallet(b.dataset.wallet); });
  }

  // How was tonight: the member's star rating of this business (venue_ratings, one per person, can be changed).
  // Owners and staff can't rate their own business (the database refuses it).
  async function rateTonight(n) {
    if (!ext.v || !(n >= 1 && n <= 5)) return;
    const prev = ext.rated;
    ext.rated = n; paintExtras();
    try {
      const { data: { session } } = await sb.auth.getSession();
      const uid = session && session.user && session.user.id;
      if (!uid) throw new Error('Please sign in again.');
      const { error } = await sb.from('venue_ratings').upsert({ user_id: uid, venue_id: ext.v.id, rating: n, updated_at: new Date().toISOString() }, { onConflict: 'user_id,venue_id' });
      if (error) throw error;
      toast('Thanks! Your rating is saved.');
    } catch (e) {
      ext.rated = prev; paintExtras();
      toast(/own business/i.test(e.message || '') ? 'You can’t rate your own business.' : (e.message || 'Could not save your rating. Try again.'));
    }
  }

  function askRedeem(id) {
    const r = (ext.rewards || []).find((x) => x.id === id);
    if (!r || ext.busy) return;
    const wrap = document.createElement('div');
    wrap.className = 'sheetwrap';
    wrap.innerHTML = '<div class="sheet" role="dialog" aria-modal="true" aria-label="Redeem reward"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px"><h2>Redeem this reward?</h2><button class="iconbtn" data-close aria-label="Close">✕</button></div>' +
      '<div class="join-offer">' + esc(r.title) + '</div><p class="sub">' + fmt(r.hearts_cost) + ' Hearts from your Hearts at ' + esc(ext.v.name) + '. Show the next screen to the staff.</p><div class="gap"></div>' +
      '<div class="stack"><button class="btn" type="button" id="xGo">Redeem for ' + fmt(r.hearts_cost) + ' Hearts</button><button class="btn secondary" type="button" data-close>Not now</button></div></div>';
    wrap.addEventListener('click', (e) => { if (e.target === wrap || e.target.closest('[data-close]')) wrap.remove(); });
    document.body.appendChild(wrap);
    document.getElementById('xGo').onclick = async (e) => {
      e.target.disabled = true; e.target.innerHTML = '<div class="spinner" style="width:20px;height:20px;border-width:2px"></div>';
      ext.busy = true;
      let res = null;
      try { const { data, error } = await sb.rpc('redeem_reward', { p_venue_id: ext.v.id, p_reward_id: r.id }); res = error ? { ok: false, error: error.message } : data; }
      catch (err) { res = { ok: false, error: 'offline' }; }
      ext.busy = false;
      const sheet = wrap.querySelector('.sheet');
      if (res && res.ok) {
        if (res.new_balance != null) ext.hearts = Number(res.new_balance);
        sheet.innerHTML = '<div class="center" style="min-height:0;padding:8px 0"><div class="success">✓</div><h2>Show this to the staff</h2>' +
          '<div class="join-offer">' + esc(res.reward_title || r.title) + '</div><p class="muted">' + esc(ext.v.name) + ' · ' + new Date().toLocaleString() + '</p>' +
          '<p class="sub">' + fmt(res.hearts_spent || r.hearts_cost) + ' Hearts used. You have ' + fmt(ext.hearts) + ' Hearts here now.</p>' +
          '<button class="btn" type="button" data-close>Done</button></div>';
      } else {
        const why = { not_authenticated: 'Please sign in again.', not_a_member: 'Check in here first to start collecting Hearts at ' + ext.v.name + '.',
          insufficient_hearts: 'You don’t have enough Hearts here yet.', reward_sold_out: 'This reward has run out.',
          reward_unavailable: 'This reward isn’t available any more.', offline: 'No internet connection. Try again.' }[res && res.error] || 'Could not redeem. Try again.';
        toast(why);
        wrap.remove();
      }
      paintExtras();
    };
  }

  // The place page's top: the business's photo softly blurred behind, its picture, name and address.
  function placeTop(v, eyebrow) {
    const img = v.cover_image || v.logo_url;
    return '<div class="cz-glow" aria-hidden="true">' + (img ? '<img src="' + esc(img) + '" alt="">' : '') + '</div>' + header() +
      '<p class="cz-eyebrow" id="vzEyebrow">' + eyebrow + '</p>' +
      '<div class="vz-hero">' + placeThumb(v, 'vz-hero-img') + '<div class="vz-hero-t"><h1 class="cz-title">' + esc(v.name) + '</h1>' +
      (placeLine(v) ? '<p class="cz-sub">' + esc(placeLine(v)) + '</p>' : '') + '</div></div>';
  }

  // ------------------------------------------------------------------ views
  async function viewScan(code) {
    loading();
    let v = null;
    try { v = await findVenue(code); }
    catch (err) {
      render(header() + '<div class="center"><h1>Connection problem</h1><p class="sub">We could not reach BarChata. Check your connection and try again.</p><button class="btn" onclick="location.reload()">Try again</button></div>');
      return;
    }
    if (!v) {
      render(header() + '<div class="center"><h1>Code not found</h1><p class="sub">This check-in code is not linked to a venue. Ask the staff for their current QR code.</p><a class="btn secondary" href="/app" data-link>Go to BarChata</a></div>');
      return;
    }
    const { data: { session } } = await sb.auth.getSession();
    // demo businesses (staff training) are never listed, but their own code works
    const shut = v.is_active === false && !v.is_demo;
    const closed = shut ? '<p class="err">This place is no longer listed on BarChata.</p>' : '';
    if (!session) {
      rememberScan(code);
      render('<div class="cz vz">' + placeTop(v, 'Earn rewards here') + notHere() + closed +
        '<div class="vz-action"><button class="cz-cta" type="button" data-go="/join">Join BarChata free</button>' +
        '<button class="cz-ghost" type="button" data-go="/app?mode=signin">I have an account</button>' +
        '<p class="cz-fine">Check in, collect Hearts, unlock rewards. No app needed.</p></div>' +
        '<div id="joinSlot"></div><div id="extras"></div>' + legal() + '</div>');
      if (!shut) { loadScanJoin(code, false); loadExtras(v, { signedIn: false }); }
      return;
    }
    render('<div class="cz vz">' + placeTop(v, 'You’re at') + notHere() + closed +
      '<div class="vz-action" id="vzAction"><button class="cz-cta" type="button" id="doCheckin"' + (shut ? ' disabled' : '') + '>Check in</button>' +
      '<p class="cz-fine">One tap. Hearts go straight to your account.</p></div>' +
      '<div id="joinSlot"></div><div id="extras"></div>' + legal() + '</div>');
    const uid = session.user && session.user.id;
    if (!shut) { loadScanJoin(code, true); loadExtras(v, { signedIn: true, uid }); }
    document.getElementById('doCheckin').onclick = async (e) => {
      const btn = e.currentTarget;
      if (btn.disabled) return;
      btn.disabled = true; btn.innerHTML = '<div class="spinner" style="width:20px;height:20px;border-width:2px;border-top-color:#000"></div>';
      try {
        const res = await checkIn(code);
        if (res && res.ok) {
          // Say what really happened (Nov 5, 2026): a repeat scan saves nothing, and a
          // venue with no Hearts left gives none - neither is "limited per visit".
          const award = (res && res.award) || {};
          const pts = Number(award.points_awarded || res.points_awarded || res.points || 0);
          const again = res.status === 'already_checked_in';
          // Saved, but the phone wasn't shown to be at the venue: Hearts wait for a scan there.
          const held = res.status === 'pending_verification';
          let line;
          if (held) line = esc(res.message || 'Your check-in is saved. Scan again at the venue to collect your Hearts.');
          else if (again) line = esc(res.message || 'You already checked in here today. You can check in again tomorrow.');
          else if (pts > 0) line = '<b class="vz-plus">+' + pts + ' Hearts</b>';
          else if (award.source === 'pool_empty' || award.points_enabled === false) line = 'Check-in saved. ' + esc(v.name) + ' isn’t giving Hearts right now.';
          else if (award.already_awarded_today) line = 'Check-in saved. Hearts here are once a day.';
          else line = 'Check-in saved.';
          const eb = document.getElementById('vzEyebrow'); if (eb) eb.textContent = held ? 'Check-in saved' : again ? 'Already checked in today' : 'You’re checked in';
          const act = document.getElementById('vzAction');
          if (act) {
            act.innerHTML = '<div class="vz-done"><span class="vz-check" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>' +
              '<div class="vz-main"><p class="vz-t">' + (held ? 'Check-in saved' : again ? 'Already checked in today' : 'You’re checked in') + '</p><p class="vz-s">' + line + '</p></div>' +
              '<a class="cz-pill" href="/app" data-link>My Hearts</a></div>';
          }
          if (!held) askGreet(v);
          fillScanJoin();
          loadExtras(v, { signedIn: true, uid, checkedIn: true }); // after a check-in the Wi-Fi password and Play now can unlock
        } else {
          const msg = { not_authenticated: 'Please sign in again.', qr_not_recognised: 'This code is not recognised.' }[res && res.error] || (res && (res.message || res.error)) || 'Could not check in.';
          toast(msg); btn.disabled = false; btn.textContent = 'Check in';
        }
      } catch (err) { toast(err.message || 'Could not check in.'); btn.disabled = false; btn.textContent = 'Check in'; }
    };
  }

  // ------------------------------------------------------------------ coaster (barchata.com/s), Nov 23, 2026
  // Every BarChata business gets the same printed coaster, so its QR has no business code in it. /s finds the business
  // the guest is sitting in as soon as it opens: one BarChata place close by opens its check-in page straight away;
  // several show as a list, closest first; with no location, every BarChata place is listed and the search box filters
  // it as you type. Only businesses on BarChata (claimed, with a BarCode, active) are listed.
  const COASTER_HERE_M = 400;    // "you are here" candidates (QR Hearts are paid within 300 m of the business)
  const COASTER_SURE_M = 120;    // nearest this close and the next 3x farther: open it straight away
  const COASTER_SURE_ACC = 250;  // only open straight away when the phone's own accuracy is this good
  const COASTER_NEAR_M = 3000;
  const COASTER_LIST_MAX = 500;  // more places than this: search on the server instead of in the page
  const COASTER_FLAG = 'bc_from_coaster';
  const VENUE_COLS = 'id, name, address, city, country, category, cover_image, logo_url, is_active, hidden_at, primary_barcode, lat, lng';
  const cst = { all: null, capped: false, loadErr: false, pos: null, near: null, loc: 'locating', noAuto: false, q: '', touched: false, remote: null, refused: 0 };

  function metres(a, b) {
    const R = 6371000, rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  const distLabel = (m) => (m < 1000 ? Math.max(10, Math.round(m / 10) * 10) + ' m' : m < 100000 ? (m / 1000).toFixed(1) + ' km' : Math.round(m / 1000) + ' km');
  const scanPath = (v) => '/scan/' + encodeURIComponent(String(v.primary_barcode || '').replace(/^@/, ''));
  // Hidden by BarChata admins (Venue Reports) or switched off: never listed.
  const onBarChata = (v) => !!(v && v.primary_barcode && v.is_active !== false && !v.hidden_at);
  const onCoasterPage = () => /^\/s\/?$/i.test(location.pathname);
  const norm = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/^@+/, '').trim();
  function fromCoaster() {
    try { const at = Number(sessionStorage.getItem(COASTER_FLAG) || 0); return Date.now() - at < 30 * 60 * 1000; } catch (e) { return false; }
  }
  // Without location, put the places most likely to be close first, from the phone's time zone (no permission needed):
  // the time zone's city (America/Toronto -> Toronto), then the same country, then everything else, A-Z in each.
  const TZ_COUNTRY = { Toronto: 'canada', Vancouver: 'canada', Edmonton: 'canada', Winnipeg: 'canada', Halifax: 'canada', Regina: 'canada', St_Johns: 'canada', Moncton: 'canada',
    New_York: 'united states', Chicago: 'united states', Denver: 'united states', Los_Angeles: 'united states', Phoenix: 'united states', Detroit: 'united states', Anchorage: 'united states',
    Sao_Paulo: 'brazil', Fortaleza: 'brazil', Recife: 'brazil', Manaus: 'brazil', Bahia: 'brazil', London: 'united kingdom', Manila: 'philippines', Mexico_City: 'mexico' };
  function homeRank() {
    let tz = '';
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { /* none */ }
    const city = tz.split('/').pop() || '';
    const country = TZ_COUNTRY[city] || '';
    const aliases = { 'united states': ['united states', 'usa', 'us'], canada: ['canada', 'ca'], brazil: ['brazil', 'brasil', 'br'], 'united kingdom': ['united kingdom', 'uk', 'gb'] };
    const names = aliases[country] || (country ? [country] : []);
    const c = city.replace(/_/g, ' ').toLowerCase();
    return (v) => {
      if (c && norm(v.city) === c) return 0;
      if (names.length && names.indexOf(norm(v.country)) >= 0) return 1;
      return 2;
    };
  }
  function byHome(arr) {
    const r = homeRank();
    return arr.slice().sort((a, b) => r(a) - r(b) || String(a.name).localeCompare(String(b.name)));
  }

  function withDist(arr) {
    if (!cst.pos) return arr;
    return arr.map((v) => Object.assign({}, v, { dist: v.lat != null && v.lng != null ? metres(cst.pos, { lat: Number(v.lat), lng: Number(v.lng) }) : null }))
      .sort((a, b) => (a.dist == null) - (b.dist == null) || (a.dist || 0) - (b.dist || 0));
  }

  async function coasterLoadAll() {
    const { data, error } = await sb.from('venues').select(VENUE_COLS)
      .eq('is_claimed', true).not('primary_barcode', 'is', null).is('hidden_at', null).order('name').limit(COASTER_LIST_MAX + 1);
    if (error) throw error;
    cst.capped = (data || []).length > COASTER_LIST_MAX;
    cst.all = (data || []).slice(0, COASTER_LIST_MAX).filter(onBarChata);
  }

  async function coasterNearby(pos) {
    const dLat = COASTER_NEAR_M / 111320;
    const dLng = dLat / Math.max(0.2, Math.cos(pos.lat * Math.PI / 180));
    const { data, error } = await sb.from('venues').select(VENUE_COLS)
      .eq('is_claimed', true).not('primary_barcode', 'is', null).is('hidden_at', null)
      .gte('lat', pos.lat - dLat).lte('lat', pos.lat + dLat)
      .gte('lng', pos.lng - dLng).lte('lng', pos.lng + dLng)
      .limit(60);
    if (error) throw error;
    return withDist((data || []).filter(onBarChata)).filter((v) => v.dist != null && v.dist <= COASTER_NEAR_M);
  }

  // Only used when there are too many places to keep in the page.
  async function coasterSearch(q) {
    q = (q || '').trim();
    const out = [];
    if (/^@?[a-z0-9_.-]{3,40}$/i.test(q)) {
      try { const v = await findVenue(q.replace(/^@/, '')); if (onBarChata(v)) out.push(v); } catch (e) { /* keep searching by name */ }
    }
    const safe = q.replace(/[%_\\]/g, ' ').trim();
    if (safe.length >= 2) {
      const { data, error } = await sb.from('venues').select(VENUE_COLS)
        .eq('is_claimed', true).not('primary_barcode', 'is', null).is('hidden_at', null)
        .ilike('name', '%' + safe + '%').order('name').limit(12);
      if (error) throw error;
      (data || []).filter(onBarChata).forEach((v) => { if (!out.some((o) => o.id === v.id)) out.push(v); });
    }
    return withDist(out);
  }

  const pinIcon = () => '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="10" r="2.6"/></svg>';
  const searchIcon = () => '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';
  const chevIcon = () => '<svg width="8" height="13" viewBox="0 0 8 13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1.5 1.5l5 5-5 5"/></svg>';
  const checkIcon = () => '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

  function placeLine(v) {
    const a = String(v.address || '').trim(), c = String(v.city || '').trim();
    return a && c && a.toLowerCase().includes(c.toLowerCase()) ? a : [a, c].filter(Boolean).join(', ');
  }
  const placeImg = (v) => v.cover_image || v.logo_url || '';
  function placeThumb(v, cls) {
    const img = placeImg(v);
    return img ? '<img class="' + cls + '" src="' + esc(img) + '" alt="" decoding="async">'
      : '<span class="' + cls + ' none" aria-hidden="true">' + initial(v.name) + '</span>';
  }

  // Coaster page, Spotlight design (Nov 23, 2026): places right here are big tiles (the closest one picked, one
  // button to join); everything else is an iPhone-style grouped list under a search bar.
  function placeRow(v) {
    return '<a class="cz-row" href="' + esc(scanPath(v)) + '" data-link>' + placeThumb(v, 'cz-thumb') +
      '<span class="cz-row-t"><span class="cz-row-n">' + esc(v.name) + '</span>' +
      (placeLine(v) ? '<span class="cz-row-a">' + esc(placeLine(v)) + '</span>' : '') + '</span>' +
      (v.dist != null ? '<span class="cz-row-d">' + distLabel(v.dist) + '</span>' : '') +
      '<span class="cz-chev">' + chevIcon() + '</span></a>';
  }
  function placeTile(v, on) {
    return '<button type="button" class="cz-tile' + (on ? ' on' : '') + '" aria-pressed="' + (on ? 'true' : 'false') + '" data-pick="' + esc(v.id) + '">' +
      (on ? '<span class="cz-tick">' + checkIcon() + '</span>' : '') + placeThumb(v, 'cz-tile-img') +
      '<span class="cz-tile-n">' + esc(v.name) + '</span>' +
      ((v.address || v.city) ? '<span class="cz-tile-a">' + esc(String(v.address || v.city).trim()) + '</span>' : '') + '</button>';
  }
  function noteCard(text, buttons) {
    return '<div class="cz-note">' + pinIcon() + '<div><p>' + text + '</p><div class="cz-note-b">' + buttons + '</div></div></div>';
  }

  function coasterView(noAuto) {
    Object.assign(cst, { pos: null, near: null, loc: 'locating', noAuto: !!noAuto, q: '', touched: false, remote: null, refused: 0, sel: null });
    watchLocationTurnedOn();
    render('<div class="cz"><div class="cz-glow" id="czGlow" aria-hidden="true"></div>' + header() +
      '<p class="cz-eyebrow" id="czEyebrow" aria-live="polite"></p>' +
      '<h1 class="cz-title" id="czTitle">Earn rewards here.</h1>' +
      '<p class="cz-sub" id="czSub">Join free. No app needed.</p>' +
      '<div id="czHere"></div><div id="czNote"></div>' +
      '<p class="cz-sec" id="czSec" hidden></p>' +
      '<form id="cs" class="cz-search" role="search" novalidate>' + searchIcon() +
      '<input id="csq" type="search" name="bc-place-search" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" aria-label="Search BarChata places" placeholder="Search places or @BarCode"></form>' +
      '<div id="cList" class="cz-group" hidden></div>' + legal() + '</div>');
    const q = document.getElementById('csq');
    let t = null, seq = 0;
    q.onfocus = () => { cst.touched = true; };
    q.oninput = () => {
      cst.touched = true; cst.q = q.value;
      clearTimeout(t);
      if (cst.capped && cst.q.trim().length >= 2) {
        t = setTimeout(async () => {
          const mine = ++seq;
          try { const r = await coasterSearch(cst.q); if (mine === seq) { cst.remote = r; coasterPaint(); } } catch (e) { if (mine === seq) { cst.remote = []; coasterPaint(); } }
        }, 300);
      } else { t = setTimeout(coasterPaint, 60); }
    };
    document.getElementById('cs').onsubmit = (e) => { e.preventDefault(); q.blur(); };
    coasterPaint();
    coasterLoadAll().then(coasterPaint).catch(() => { cst.loadErr = true; coasterPaint(); });
    coasterFind();
  }

  async function coasterFind() {
    cst.loc = 'locating'; coasterPaint();
    const p = await locate();
    if (!onCoasterPage()) return;
    if (p.error) {
      cst.loc = p.error === 'denied' ? 'denied' : 'unavailable';
      if (p.error === 'denied') { cst.refused++; cst.blocked = !!p.blocked; }
      coasterPaint();
      return;
    }
    cst.refused = 0;
    cst.pos = p;
    try { cst.near = await coasterNearby(p); } catch (e) { cst.near = []; }
    if (!onCoasterPage()) return;
    const here = cst.near.filter((v) => v.dist <= COASTER_HERE_M);
    cst.loc = here.length ? 'here' : 'far';
    // Open straight away only when there is no doubt. Two places in the same building (or closer together than the
    // phone can tell apart) always ask.
    const sure = here.length > 0 && p.acc <= COASTER_SURE_ACC &&
      (here.length === 1 || (here[0].dist <= COASTER_SURE_M && here[1].dist > 3 * here[0].dist &&
        here[1].dist - here[0].dist > Math.max(p.acc || 0, 60)));
    if (sure && !cst.noAuto && !cst.touched && !cst.q.trim()) { history.replaceState({}, '', scanPath(here[0])); route(); return; }
    coasterPaint();
  }

  function coasterPaint() {
    const el = (id) => document.getElementById(id);
    const box = el('cList');
    if (!box) return;
    const q = cst.q.trim();
    const off = cst.loc === 'denied' || cst.loc === 'unavailable';
    const here = cst.pos ? (cst.near || []).filter((v) => v.dist <= COASTER_HERE_M) : [];
    const tiles = !q && cst.loc === 'here' ? here.slice(0, 4) : [];
    if (tiles.length && !tiles.some((v) => String(v.id) === String(cst.sel))) cst.sel = String(tiles[0].id);
    const sel = tiles.find((v) => String(v.id) === String(cst.sel)) || null;

    // Headline
    let eyebrow = '', title = 'Earn rewards here.', sub = 'Join free. No app needed.';
    if (cst.loc === 'locating') eyebrow = '<span class="spinner sm"></span><span>Finding your place</span>';
    else if (tiles.length > 1) { eyebrow = tiles.length + ' places right here'; title = 'Which one are you in?'; sub = ''; }
    else if (tiles.length === 1) { eyebrow = 'Right here'; title = 'Is this your place?'; sub = ''; }
    else if (cst.loc === 'far') { eyebrow = 'No BarChata place right here'; title = 'Pick your place.'; sub = 'Join free. No app needed.'; }
    else if (off) sub = 'Pick the place you’re in. Join free, no app needed.';
    el('czEyebrow').innerHTML = eyebrow; el('czEyebrow').hidden = !eyebrow;
    el('czTitle').textContent = title;
    el('czSub').textContent = sub; el('czSub').hidden = !sub;

    // Soft, blurred photo of the picked place behind the top of the page
    const glow = el('czGlow'), src = sel ? placeImg(sel) : '';
    if ((glow.dataset.src || '') !== src) { glow.dataset.src = src; glow.innerHTML = src ? '<img src="' + esc(src) + '" alt="">' : ''; }

    // Places right here: tiles + one join button
    const hereBox = el('czHere');
    if (cst.loc === 'locating' && !q) {
      hereBox.innerHTML = '<div class="cz-tiles" aria-hidden="true"><div class="cz-tile sk"></div><div class="cz-tile sk"></div></div>';
    } else if (tiles.length) {
      hereBox.innerHTML = '<div class="cz-tiles' + (tiles.length === 1 ? ' one' : '') + '">' + tiles.map((v) => placeTile(v, String(v.id) === String(cst.sel))).join('') + '</div>' +
        '<a class="cz-cta" href="' + esc(scanPath(sel)) + '" data-link><span class="cz-cta-n">Join ' + esc(sel.name) + '</span><span>&nbsp;— it’s free</span></a>' +
        '<p class="cz-fine">No app needed</p>';
      hereBox.querySelectorAll('[data-pick]').forEach((b) => { b.onclick = () => { cst.sel = b.getAttribute('data-pick'); coasterPaint(); }; });
    } else {
      hereBox.innerHTML = '';
    }

    // Location off or failed
    let note = '';
    if (!q && cst.loc === 'denied' && cst.blocked) note = noteCard((isIOS() ? 'Your iPhone is blocking location for Safari' : 'Location is blocked in your browser settings') + ', so we can’t find your place for you.', '<button type="button" class="cz-pill on" id="cHow">Show me how</button><button type="button" class="cz-pill" id="cAgain">Try again</button>');
    else if (!q && cst.loc === 'denied' && cst.refused >= 2) note = noteCard('Location is still off. If you just turned it on, refresh this page.', '<button type="button" class="cz-pill on" id="cReload">Refresh</button><button type="button" class="cz-pill" id="cHow">How to turn it on</button>');
    else if (!q && cst.loc === 'denied') note = noteCard('Location is off, so we can’t find your place for you.', '<button type="button" class="cz-pill on" id="cHow">Turn location on</button><button type="button" class="cz-pill" id="cAgain">Try again</button>');
    else if (!q && cst.loc === 'unavailable') note = noteCard('We couldn’t get your location.', '<button type="button" class="cz-pill on" id="cAgain">Try again</button>');
    el('czNote').innerHTML = note;
    const how = el('cHow'); if (how) how.onclick = showLocationHelp;
    const again = el('cAgain'); if (again) again.onclick = () => { lastFix = null; coasterFind(); };
    const reload = el('cReload'); if (reload) reload.onclick = () => location.reload();

    // Section label above the search bar
    let sec = '';
    if (q) sec = 'Results';
    else if (tiles.length) sec = 'Somewhere else?';
    else if (cst.loc === 'far') sec = 'Closest to you';
    else if (off) sec = 'All places';
    el('czSec').textContent = sec; el('czSec').hidden = !sec;

    // List
    let list = null, empty = '';
    if (q) {
      if (cst.capped) list = q.length >= 2 ? cst.remote : null;
      else if (cst.all) {
        const n = norm(q);
        const hits = cst.all.filter((v) => [v.name, v.city, v.address, v.primary_barcode].some((x) => norm(x).includes(n)));
        list = cst.pos ? withDist(hits) : byHome(hits);
      }
      empty = 'No BarChata place matches “' + esc(q) + '”. Check the spelling, or ask the staff for their @BarCode.';
    } else if (cst.pos) {
      const notTile = (v) => !tiles.some((t2) => String(t2.id) === String(v.id));
      const others = (cst.near || []).filter(notTile);
      list = others.length ? others.slice(0, 6) : (cst.all ? withDist(cst.all).filter(notTile).slice(0, 6) : null);
    } else if (cst.loc !== 'locating') {
      list = cst.capped ? [] : (cst.all ? byHome(cst.all) : null);
      empty = cst.capped ? 'Type the name of the place above.' : '';
    } else {
      list = [];
    }
    if (cst.loadErr && !list) {
      box.className = 'cz-bare'; box.hidden = false;
      box.innerHTML = '<p class="err">We could not load BarChata places. Check your connection.</p><div class="gap"></div><button class="btn secondary" type="button" onclick="location.reload()">Try again</button>';
      return;
    }
    if (list == null) { box.className = 'cz-bare'; box.hidden = false; box.innerHTML = '<div class="spinner" style="margin:12px auto"></div>'; return; }
    if (list.length) { box.className = 'cz-group'; box.hidden = false; box.innerHTML = list.map(placeRow).join(''); }
    else if (empty) { box.className = 'cz-bare'; box.hidden = false; box.innerHTML = '<p class="muted">' + empty + '</p>'; }
    else { box.hidden = true; box.innerHTML = ''; }
  }

  function showLocationHelp() {
    const steps = isIOS()
      ? '<ol class="steps"><li>Open the <b>Settings</b> app › <b>Privacy & Security</b> › <b>Location Services</b>. Turn it <b>On</b>.</li>' +
        '<li>In that list, tap <b>Safari Websites</b> › <b>While Using the App</b>, and turn on <b>Precise Location</b>.</li>' +
        '<li>Go back to <b>Settings</b> › <b>Apps</b> › <b>Safari</b> › <b>Location</b> (under Settings for Websites) and choose <b>Ask</b> or <b>Allow</b>.</li>' +
        '<li>Back in Safari, tap the page menu next to the address (<b>≡</b>, <b>aA</b> or <b>⋯</b>) › <b>Website Settings</b> › <b>Location</b> › <b>Allow</b>.</li>' +
        '<li>Come back to this page and tap <b>Try again</b>.</li></ol>'
      : isAndroid()
        ? '<ol class="steps"><li>Tap the icon to the left of the address.</li><li>Tap <b>Permissions</b> (or <b>Site settings</b>) and set <b>Location</b> to <b>Allow</b>.</li><li>Make sure <b>Location</b> is on in your quick settings.</li><li>Come back to this page. It finds your place by itself.</li></ol>'
        : '<ol class="steps"><li>Click the icon to the left of the address.</li><li>Set <b>Location</b> to <b>Allow</b>.</li><li>Come back to this page. It finds your place by itself.</li></ol>';
    const wrap = document.createElement('div');
    wrap.className = 'sheetwrap';
    wrap.innerHTML = '<div class="sheet" role="dialog" aria-modal="true" aria-label="Turn location on"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px"><h2>Turn location on</h2><button class="iconbtn" data-close aria-label="Close">✕</button></div>' +
      steps + '<div class="gap"></div><button class="btn" type="button" id="cRetry">' + pinIcon() + 'Try again</button></div>';
    wrap.addEventListener('click', (e) => { if (e.target === wrap || e.target.closest('[data-close]')) wrap.remove(); });
    document.body.appendChild(wrap);
    document.getElementById('cRetry').onclick = () => { wrap.remove(); lastFix = null; coasterFind(); };
  }

  // Safari does not tell an open page that location was turned on. Ask again whenever the guest comes back to the
  // page (from the Settings app or the site menu) or the browser reports the permission changed. Set up once.
  let watchingLocation = false;
  function watchLocationTurnedOn() {
    if (watchingLocation) return;
    watchingLocation = true;
    const retry = () => {
      if (!onCoasterPage() || (cst.loc !== 'denied' && cst.loc !== 'unavailable') || cst.touched && cst.q.trim()) return;
      lastFix = null;
      coasterFind();
    };
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') retry(); });
    window.addEventListener('pageshow', (e) => { if (e.persisted) retry(); });
    try {
      if (navigator.permissions && navigator.permissions.query) {
        navigator.permissions.query({ name: 'geolocation' }).then((ps) => { ps.onchange = () => { if (ps.state !== 'denied') retry(); }; }).catch(() => {});
      }
    } catch (e) { /* older browsers: the Try again button still works */ }
  }

  function viewCoaster(params) {
    try { sessionStorage.setItem(COASTER_FLAG, String(Date.now())); } catch (e) { /* private mode */ }
    coasterView(!!params.get('list'));
  }

  const notHere = () => (fromCoaster() ? '<p class="muted not-here"><a href="/s?list=1" data-link>Not this place? Pick the right one</a></p>' : '');

  function legal() {
    return '<p class="legal">By continuing you agree to the <a href="/terms">Terms</a> and <a href="/privacy">Privacy Policy</a>. BarChata is for people of legal drinking age.</p>';
  }

  // ---- Sign in, join and password pages (Dec 24, 2026): the same look as Biz, Partners and Marketplace.
  // Google and Apple come back to /app/oauth. That address must be on the sign-in server's allowed list
  // (Supabase, Authentication, URL Configuration) before SOCIAL_SIGNIN is turned on.
  const SOCIAL_SIGNIN = true;
  const G_ICON = '<svg viewBox="0 0 256 262" width="18" height="18" aria-hidden="true"><path fill="#4285f4" d="M255.878 133.451c0-10.734-.871-18.567-2.756-26.69H130.55v48.448h71.947c-1.45 12.04-9.283 30.172-26.69 42.356l-.244 1.622l38.755 30.023l2.685.268c24.659-22.774 38.875-56.282 38.875-96.027"/><path fill="#34a853" d="M130.55 261.1c35.248 0 64.839-11.605 86.453-31.622l-41.196-31.913c-11.024 7.688-25.82 13.055-45.257 13.055c-34.523 0-63.824-22.773-74.269-54.25l-1.531.13l-40.298 31.187l-.527 1.465C35.393 231.798 79.49 261.1 130.55 261.1"/><path fill="#fbbc05" d="M56.281 156.37c-2.756-8.123-4.351-16.827-4.351-25.82c0-8.994 1.595-17.697 4.206-25.82l-.073-1.73L15.26 71.312l-1.335.635C5.077 89.644 0 109.517 0 130.55s5.077 40.905 13.925 58.602z"/><path fill="#eb4335" d="M130.55 50.479c24.514 0 41.05 10.589 50.479 19.438l36.844-35.974C195.245 12.91 165.798 0 130.55 0C79.49 0 35.393 29.301 13.925 71.947l42.211 32.783c10.59-31.477 39.891-54.251 74.414-54.251"/></svg>';
  const EYE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const SUN = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';
  const MOON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/></svg>';
  const lookNow = () => document.documentElement.dataset.theme || phoneLook();
  function flipLook() {
    const next = lookNow() === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => { m.content = next === 'dark' ? '#0A0A0E' : '#F2F2F7'; });
    try {
      const shared = /(^|\.)barchata\.com$/.test(location.hostname) ? '; domain=.barchata.com' : '';
      document.cookie = 'bc_look=' + next + '; path=/; max-age=31536000; samesite=lax' + shared + (location.protocol === 'https:' ? '; secure' : '');
    } catch (e) { /* cookies blocked: it holds until the page closes */ }
    paintMode();
  }
  function paintMode() {
    const b = document.getElementById('auMode'); if (!b) return;
    const dark = lookNow() === 'dark';
    b.innerHTML = dark ? SUN : MOON;
    b.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
    b.title = b.getAttribute('aria-label');
  }
  const pwField = (id, label, auto, right) =>
    '<div class="field"><div class="lab"><label for="' + id + '">' + label + '</label>' + (right || '') + '</div><div class="pw"><input id="' + id + '" type="password" autocomplete="' + auto + '" minlength="6" required><button type="button" data-eye="' + id + '" aria-label="Show password">' + EYE + '</button></div></div>';
  function authPage(html) {
    render('<div class="au"><div class="au-side"><div class="au-bar"><a class="au-logo" href="/app" data-link><img src="' + LOGO + '" alt="">BarChata</a><button type="button" class="au-mode" id="auMode"></button></div>' +
      '<main class="au-col">' + html + '</main></div>' +
      '<aside class="au-poster" aria-hidden="true"><div class="au-rcpt"><div class="au-slot"></div><div class="au-clip"><div class="au-paper"><div class="au-head"><img src="' + LOGO + '" alt="">BarChata</div><hr>' +
      '<ul><li>Check in</li><li>Earn Hearts</li><li>Swap them for rewards</li><li>Find events near you</li></ul><hr><div class="au-total"><span>Total</span><span>Free</span></div>' +
      '<div class="au-qr">' + qrSvg('https://barchata.com/get') + '<span>Scan with your phone to get the app</span></div></div></div></div>' +
      '<div><p class="au-line">Going out pays you back.</p><p class="au-s">Collect Hearts at the places you already love.</p></div></aside></div>', true);
    paintMode();
    document.getElementById('auMode').onclick = flipLook;
    document.querySelectorAll('[data-eye]').forEach((b) => (b.onclick = () => {
      const i = document.getElementById(b.dataset.eye), show = i.type === 'password';
      i.type = show ? 'text' : 'password'; b.setAttribute('aria-label', show ? 'Hide password' : 'Show password'); b.setAttribute('aria-pressed', String(show));
    }));
    document.querySelectorAll('[data-oauth]').forEach((b) => (b.onclick = () => startOAuth(b)));
  }
  const oauthRow = () => (SOCIAL_SIGNIN ? '<div class="au-or"><span>Or continue with</span><div><button type="button" class="btn secondary" data-oauth="google" aria-label="Continue with Google">' + G_ICON + 'Google</button><button type="button" class="btn secondary" data-oauth="apple" aria-label="Continue with Apple">' + STORE_A + 'Apple</button></div></div>' : '');
  async function startOAuth(b) {
    b.disabled = true;
    const ref = document.getElementById('ref');
    if (ref && ref.value.trim()) { try { localStorage.setItem('pending_referral_code', ref.value.trim().replace(/^@/, '').toLowerCase()); } catch (e) {} }
    const provider = b.dataset.oauth;
    const { error } = await sb.auth.signInWithOAuth({ provider, options: { redirectTo: AUTH_HOME + '/app/oauth', queryParams: provider === 'google' ? { prompt: 'select_account' } : undefined } });
    if (error) { b.disabled = false; document.getElementById('authErr').textContent = "That didn't open. Please try again, or use your email and password."; }
  }
  /** Signed in: back to where they came from (a game, a scan), otherwise home. */
  function afterAuth() {
    const back = takeReturn();
    if (back) { location.href = back; return; }
    const pending = takeScan();
    go(pending ? '/scan/' + encodeURIComponent(pending) : '/app');
  }
  /** Came in with Google or Apple and has no BarCode yet: a new member. The birthday is checked before anything else. */
  async function needsFinish(session) {
    const u = session.user, p = (u.app_metadata && u.app_metadata.provider) || 'email';
    if (p === 'email') return false;
    const k = 'bc_member_ok:' + u.id;
    try { if (localStorage.getItem(k)) return false; } catch (e) {}
    const { data, error } = await sb.from('profiles').select('username').eq('id', u.id).maybeSingle();
    if (error || (data && data.username)) { if (!error) { try { localStorage.setItem(k, '1'); } catch (e) {} } return false; }
    return true;
  }
  function viewFinish(session) {
    const m = session.user.user_metadata || {};
    let ref = ''; try { ref = localStorage.getItem('pending_referral_code') || ''; } catch (e) {}
    authPage('<div><h1>Almost there</h1><p class="sub">Pick your BarCode and tell us your birthday.</p></div>' +
      '<form id="ff" class="stack" novalidate>' + handleField(cleanHandle(m.full_name || m.name || (session.user.email || '').split('@')[0]).slice(0, 20)) + dobField() + refField(ref) + tipsField() +
      '<p class="err" id="authErr" role="alert"></p><button class="btn" id="authBtn">Create account</button></form>' +
      '<p class="legal"><button type="button" class="au-link" id="notMe">Use a different account</button></p>' + legal());
    const h = document.getElementById('handle'), dob = document.getElementById('dob'), errEl = document.getElementById('authErr');
    h.oninput = () => { h.value = cleanHandle(h.value); };
    dob.oninput = () => { dob.value = formatDob(dob.value); };
    document.getElementById('notMe').onclick = async () => { await sb.auth.signOut({ scope: 'local' }); go('/app'); };
    document.getElementById('ff').onsubmit = async (e) => {
      e.preventDefault(); errEl.textContent = '';
      const btn = document.getElementById('authBtn'); btn.disabled = true;
      const bad = checkDob(dob.value) || (await checkHandle(cleanHandle(h.value)));
      if (bad) { errEl.textContent = bad; btn.disabled = false; return; }
      const { error } = await finishMember(session.user.id, cleanHandle(h.value), dob.value, String(m.full_name || m.name || '').trim().slice(0, 80));
      if (error) { errEl.textContent = error.message; btn.disabled = false; return; }
      afterAuth();
    };
  }
  /** Birthday first, then the BarCode: the BarCode is what marks a member as finished. */
  async function finishMember(uid, handle, dob, name) {
    const tips = !!(document.getElementById('tips') || {}).checked;
    const { error: bErr } = await sb.from('profile_private').upsert({ profile_id: uid, date_of_birth: dob, email_tips_opt_in: tips, email_tips_opt_in_at: tips ? new Date().toISOString() : null }, { onConflict: 'profile_id' });
    if (bErr) return { error: bErr };
    const r = await saveHandle(uid, handle, name);
    if (r.error) return r;
    try { localStorage.setItem('bc_member_ok:' + uid, '1'); } catch (x) {}
    const code = (document.getElementById('ref').value || '').trim().replace(/^@/, '').toLowerCase();
    try { if (code) localStorage.setItem('pending_referral_code', code); else localStorage.removeItem('pending_referral_code'); } catch (x) {}
    toast((await claimPendingReferral()) || 'Welcome to BarChata!');
    return {};
  }
  const handleField = (v) => '<div class="field"><label for="handle">Choose your BarCode</label><div class="prefix"><span>@</span><input id="handle" autocapitalize="off" autocomplete="username" placeholder="yourname" value="' + esc(v || '') + '"></div></div>';
  const dobField = () => '<div class="field"><label for="dob">Date of birth</label><input id="dob" inputmode="numeric" placeholder="YYYY-MM-DD" autocomplete="bday"></div>';
  const refField = (v) => '<div class="field"><label for="ref">Referral code (optional)</label><div class="prefix"><span>@</span><input id="ref" value="' + esc(String(v || '').replace(/^@/, '')) + '" autocapitalize="off"></div></div>';
  const tipsField = () => '<label class="check"><input type="checkbox" id="tips"><span>Send me BarChata tips and offers by email. You can unsubscribe any time.</span></label>';

  function viewAuth(mode, message) {
    const ref = new URLSearchParams(location.search).get('ref') || '';
    const isUp = mode === 'signup';
    authPage('<div><h1>' + (isUp ? 'Join BarChata' : 'Welcome back') + '</h1>' +
      '<p class="sub">' + (isUp ? 'Check in at places, earn Hearts and get rewarded. Free.' : 'Sign in with the same account you use in the BarChata app.') + '</p></div>' +
      '<div class="tabs"><button data-mode="signup" class="' + (isUp ? 'on' : '') + '" aria-pressed="' + isUp + '">Join</button><button data-mode="signin" class="' + (isUp ? '' : 'on') + '" aria-pressed="' + !isUp + '">Sign in</button></div>' +
      '<form id="authForm" class="stack" novalidate>' +
      '<div class="field"><label for="email">Email</label><input id="email" type="email" autocomplete="email" inputmode="email" placeholder="you@example.com" required></div>' +
      pwField('pw', 'Password', isUp ? 'new-password' : 'current-password', isUp ? '' : '<button type="button" id="forgot">Forgot password?</button>') +
      (isUp ? handleField('') + dobField() + refField(ref) + tipsField() : '') +
      '<p class="err" id="authErr" role="alert">' + esc(message || '') + '</p>' +
      '<button class="btn" type="submit" id="authBtn">' + (isUp ? 'Create account' : 'Sign in') + '</button>' +
      '</form>' + oauthRow() + legal());
    document.querySelectorAll('[data-mode]').forEach((b) => (b.onclick = () => viewAuth(b.dataset.mode)));
    const dob = document.getElementById('dob');
    const handleEl = document.getElementById('handle');
    if (handleEl) handleEl.oninput = () => { handleEl.value = cleanHandle(handleEl.value); };
    if (dob) dob.oninput = () => { dob.value = formatDob(dob.value); };
    const forgot = document.getElementById('forgot');
    if (forgot) forgot.onclick = async () => {
      const email = document.getElementById('email').value.trim().toLowerCase();
      if (!email) { document.getElementById('authErr').textContent = 'Type your email first.'; return; }
      const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: AUTH_HOME + '/app/reset' });
      toast(error ? error.message : 'Check your email for a reset link.');
    };
    document.getElementById('authForm').onsubmit = async (e) => {
      e.preventDefault();
      const errEl = document.getElementById('authErr'); errEl.textContent = '';
      const email = document.getElementById('email').value.trim().toLowerCase();
      const pw = document.getElementById('pw').value;
      if (!/^\S+@\S+\.\S+$/.test(email)) { errEl.textContent = 'Enter a valid email.'; return; }
      if (pw.length < 6) { errEl.textContent = 'Password must be at least 6 characters.'; return; }
      const btn = document.getElementById('authBtn'); btn.disabled = true;
      try {
        if (isUp) {
          const handle = cleanHandle(handleEl.value);
          const hErr = await checkHandle(handle);
          if (hErr) { errEl.textContent = hErr; btn.disabled = false; return; }
          const dobErr = checkDob(dob.value); // age gate BEFORE creating the account, same rule as the app
          if (dobErr) { errEl.textContent = dobErr; btn.disabled = false; return; }
          const { data, error } = await sb.auth.signUp({ email, password: pw });
          if (error) throw error;
          if (!data.session) { authPage('<div><h1>Check your email</h1><p class="sub">Tap the link we sent to ' + esc(email) + ' to finish joining.</p></div>'); return; }
          const uid = data.user.id;
          // The profile row is created by the database when the account is made; set the handle on it.
          const { error: pErr } = await finishMember(uid, handle, dob.value);
          if (pErr) toast('Account created. Set your BarCode on the next screen.');
        } else {
          const { error } = await sb.auth.signInWithPassword({ email, password: pw });
          if (error) throw error;
        }
        afterAuth();
      } catch (err) {
        errEl.textContent = (err && err.message) || 'Something went wrong.';
        btn.disabled = false;
      }
    };
  }

  /** link = the token from the email. It is used when the password is saved, not when the page opens: phones and email
   *  scanners can open a link more than once, and the first open would use it up. */
  function viewReset(link) {
    authPage('<div><h1>Set a new password</h1><p class="sub">You will use it in the BarChata app too.</p></div><form id="rf" class="stack" novalidate>' + pwField('np', 'New password', 'new-password') + '<p class="err" id="re" role="alert"></p><button class="btn" id="rb">Save password</button></form>');
    document.getElementById('rf').onsubmit = async (e) => {
      e.preventDefault();
      const pw = document.getElementById('np').value, errEl = document.getElementById('re'), btn = document.getElementById('rb');
      errEl.textContent = '';
      if (pw.length < 6) { errEl.textContent = 'At least 6 characters.'; return; }
      btn.disabled = true;
      if (link) {
        const { error: le } = await sb.auth.verifyOtp(link);
        if (le) {
          if (le.status >= 400 && le.status < 500 && le.status !== 429) return resetExpired();
          errEl.textContent = 'That did not go through. Check your connection and try again.'; btn.disabled = false; return;
        }
        link = null;
      }
      const { error } = await sb.auth.updateUser({ password: pw });
      if (error) { errEl.textContent = error.message; btn.disabled = false; return; }
      toast('Password updated.'); go('/app');
    };
  }
  function resetExpired() {
    history.replaceState({}, '', '/app');
    return viewAuth('signin', 'That reset link has expired. Tap Forgot password to get a new one.');
  }
  /** The link in the reset email: ?token_hash=...&type=recovery, or already signed in by it. */
  async function resetFromLink(params) {
    const token = params.get('token_hash');
    if (token) {
      history.replaceState({}, '', '/app/reset');
      return viewReset({ token_hash: token, type: params.get('type') || 'recovery' });
    }
    if (/[#&]error(_code)?=/.test(location.hash)) return resetExpired();
    if ((await sb.auth.getSession()).data.session) return viewReset();
    return resetExpired();
  }

  function qrSvg(text) {
    const q = qrcode(0, 'M'); q.addData(text); q.make();
    return q.createSvgTag({ cellSize: 6, margin: 0, scalable: true });
  }

  // Referral Hearts are checked and paid on the server (claim_member_referral).
  // The code is kept until the server gives a final answer, so someone who
  // had to confirm their email first still gets it on their first visit.
  async function claimPendingReferral() {
    let code = '';
    try { code = localStorage.getItem('pending_referral_code') || ''; } catch (x) {}
    if (!code) return '';
    const { data, error } = await sb.rpc('claim_member_referral', { p_code: code });
    if (error) return ''; // server not ready or offline: try again next visit
    try { localStorage.removeItem('pending_referral_code'); } catch (x) {}
    if (data && data.success) return 'Welcome! You and @' + code + ' each got ' + (data.hearts || 100) + ' Hearts.';
    return '';
  }

  async function viewHome(session) {
    claimPendingReferral().then((m) => { if (m) toast(m); });
    claimJoins();
    loading();
    const uid = session.user.id;
    const [{ data: p }, { data: cks }] = await Promise.all([
      sb.from('profiles').select('username, full_name, bar_points, barcode, avatar_url').eq('id', uid).maybeSingle(),
      sb.from('checkins').select('venue_id, created_at, points_earned').eq('user_id', uid).order('created_at', { ascending: false }).limit(8),
    ]);
    const ids = Array.from(new Set((cks || []).map((c) => c.venue_id).filter(Boolean)));
    let names = {};
    if (ids.length) { // venues fetched separately - FK joins fail silently
      const { data: vs } = await sb.from('venues').select('id, name, city').in('id', ids);
      (vs || []).forEach((v) => { names[v.id] = v; });
    }
    const handle = p && p.username ? '@' + p.username : '';
    const hearts = (p && p.bar_points) || 0;
    const code = (p && (p.barcode || (p.username ? '@' + p.username : ''))) || '';
    const history = (cks || []).map((c) => {
      const v = names[c.venue_id] || {};
      return '<div class="row"><div><div class="t">' + esc(v.name || 'Venue') + '</div><div class="muted">' + esc(v.city || '') + ' · ' + new Date(c.created_at).toLocaleDateString() + '</div></div>' +
        (c.points_earned ? '<span class="pill">+' + c.points_earned + '</span>' : '') + '</div>';
    }).join('') || '<p class="muted">No check-ins yet. Scan a venue QR code to check in.</p>';

    render(header('<button class="iconbtn" id="out" title="Sign out" aria-label="Sign out">⎋</button>') +
      '<h1>Hi ' + esc(handle || 'there') + '</h1><p class="sub">Scan a venue\'s BarChata QR code to check in and earn Hearts.</p><div class="gap"></div>' +
      installBanner() +
      '<div class="card"><div class="muted">YOUR HEARTS</div><div class="hearts"><span class="n">' + hearts.toLocaleString() + '</span><span class="muted">Hearts</span></div></div><div class="gap"></div>' +
      '<div id="giftHome"></div>' + '<template id="giftHomeT"><a class="card gift-home" href="/gift" data-link><span class="gift-badge sm">' + GIFT + '</span><span><b>Send a gift</b><small>Treat a friend to a drink or a bite with your Hearts</small></span><span class="chev">›</span></a><div class="gap"></div></template>' +
      (code
        ? '<div class="card"><h2>My BarCode</h2><p class="muted" style="margin:4px 0 12px">' + esc(code) + ' · friends scan this to find you on BarChata</p><div class="qr">' + qrSvg('https://barchata.com/u/' + encodeURIComponent(code.replace(/^@/, ''))) + '</div></div><div class="gap"></div>'
        : '<div class="card"><h2>Choose your BarCode</h2><p class="muted" style="margin:4px 0 12px">Your BarCode is your @name. Friends use it to find you, and it shows on every check-in.</p>' +
          '<form id="hf" class="stack"><div class="prefix"><span>@</span><input id="h2" class="hinput" autocapitalize="off" placeholder="yourname" style="height:52px;border-radius:12px;background:var(--card);border:1px solid var(--line);font-size:16px;outline:none"></div>' +
          '<p class="err" id="h2e"></p><button class="btn">Save my BarCode</button></form></div><div class="gap"></div>') +
      '<div class="card"><h2 style="margin-bottom:6px">Recent check-ins</h2>' + history + '</div><div class="gap"></div>' +
      '<div class="card"><div style="display:flex;justify-content:space-between;align-items:center"><h2>Near me</h2><button class="btn secondary" style="width:auto;height:36px;padding:0 14px;font-size:14px" id="near">Show</button></div><div id="nearList" style="margin-top:8px"></div></div>' +
      appBanner());
    document.getElementById('out').onclick = async () => { await sb.auth.signOut({ scope: 'local' }); go('/app'); };
    document.getElementById('near').onclick = nearMe;
    const hf = document.getElementById('hf');
    if (hf) {
      const h2 = document.getElementById('h2');
      h2.oninput = () => { h2.value = cleanHandle(h2.value); };
      hf.onsubmit = async (e) => {
        e.preventDefault();
        const h = cleanHandle(h2.value);
        const err = await checkHandle(h);
        if (err) { document.getElementById('h2e').textContent = err; return; }
        const { error } = await saveHandle(uid, h);
        if (error) { document.getElementById('h2e').textContent = error.message; return; }
        toast('Saved. Your BarCode is @' + h);
        viewHome(session);
      };
    }
    giftsOn().then((on) => { const t = document.getElementById('giftHomeT'); const h = document.getElementById('giftHome'); if (on && t && h) h.replaceWith(t.content.cloneNode(true)); });
    wireInstall();
  }

  function nearMe() {
    const box = document.getElementById('nearList');
    if (!navigator.geolocation) { box.innerHTML = '<p class="muted">Location is not available on this device.</p>'; return; }
    box.innerHTML = '<div class="spinner" style="margin:10px auto"></div>';
    navigator.geolocation.getCurrentPosition(async (pos) => {
      const { data, error } = await sb.rpc('search_venues_nearby', { p_query: '', p_lat: pos.coords.latitude, p_lng: pos.coords.longitude, p_limit: 12 });
      if (error) { box.innerHTML = '<p class="err">' + esc(error.message) + '</p>'; return; }
      box.innerHTML = (data || []).map((v) => '<div class="row"><div><div class="t">' + esc(v.name) + '</div><div class="muted">' + esc(v.category || '') + (v.city ? ' · ' + esc(v.city) : '') + '</div></div><span class="muted">' +
        (v.distance_m != null ? (v.distance_m < 1000 ? Math.round(v.distance_m) + ' m' : (v.distance_m / 1000).toFixed(1) + ' km') : '') + '</span></div>').join('') || '<p class="muted">No venues found nearby.</p>';
      // Owners browsing their own neighbourhood: point them at the claim flow on Biz.
      box.innerHTML += '<p class="muted" style="margin-top:14px">Own one of these places? <a href="https://biz.barchata.com/directory" target="_blank" rel="noopener">Claim it free on BarChata Biz</a></p>';
    }, () => { box.innerHTML = '<p class="muted">Allow location to see places near you.</p>'; }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 });
  }

  // ------------------------------------------------------------------ install / app store
  let deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredPrompt = e; });
  const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
  // The banner is always tappable. Chrome/Edge/Android get the real install
  // prompt when the browser offers one; everyone else gets clear steps.
  const isAndroid = () => /android/i.test(navigator.userAgent);
  const isMobile = () => isIOS() || isAndroid();
  function installBanner() {
    if (standalone()) return '';
    const text = isMobile() ? 'Add BarChata to your home screen for one-tap check-ins.' : 'Open BarChata on your phone and add it to your home screen.';
    return '<button type="button" class="banner" id="installBanner" style="width:100%;text-align:left;cursor:pointer;color:inherit;font:inherit">' +
      '<img src="' + LOGO + '" width="40" height="40" style="border-radius:10px" alt="">' +
      '<div style="flex:1"><div class="t">Install BarChata</div><div class="d">' + text + '</div></div>' +
      '<span class="btn" style="width:auto;height:36px;padding:0 14px;font-size:14px;display:inline-flex;align-items:center">' + (isMobile() ? 'Install' : 'Show me') + '</span></button><div class="gap"></div>';
  }
  function installSteps() {
    if (isIOS()) {
      const safari = /safari/i.test(navigator.userAgent) && !/crios|fxios|edgios/i.test(navigator.userAgent);
      return (safari ? '' : '<p class="muted" style="margin-bottom:10px">First open this page in <b>Safari</b>.</p>') +
        '<ol class="steps"><li>Tap the <b>Share</b> button (square with an arrow) at the bottom of Safari.</li><li>Scroll down and tap <b>Add to Home Screen</b>.</li><li>Tap <b>Add</b>. BarChata now opens like an app.</li></ol>';
    }
    if (isAndroid()) {
      return '<ol class="steps"><li>Tap the <b>⋮</b> menu at the top right of Chrome.</li><li>Tap <b>Install app</b> or <b>Add to Home screen</b>.</li><li>Tap <b>Install</b>. BarChata now opens like an app.</li></ol>';
    }
    return '<p class="muted" style="margin-bottom:12px">Scan this with your phone camera to open BarChata there, then add it to your home screen.</p>' +
      '<div class="qr" style="max-width:220px;margin:0 auto">' + qrSvg(location.origin + '/app') + '</div>';
  }
  function showInstallSheet() {
    const wrap = document.createElement('div');
    wrap.className = 'sheetwrap';
    wrap.innerHTML = '<div class="sheet" role="dialog" aria-modal="true" aria-label="Install BarChata"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px"><h2>Install BarChata</h2><button class="iconbtn" data-close aria-label="Close">✕</button></div>' + installSteps() + '</div>';
    wrap.addEventListener('click', (e) => { if (e.target === wrap || e.target.closest('[data-close]')) wrap.remove(); });
    document.body.appendChild(wrap);
  }
  function wireInstall() {
    const b = document.getElementById('installBanner'); if (!b) return;
    b.onclick = async () => {
      if (deferredPrompt) {
        deferredPrompt.prompt();
        const r = await deferredPrompt.userChoice; deferredPrompt = null;
        if (r && r.outcome === 'accepted') { if (b.nextElementSibling) b.nextElementSibling.remove(); b.remove(); }
        return;
      }
      showInstallSheet();
    };
  }
  function appBanner() {
    if (!APP_STORE_LIVE && !PLAY_STORE_LIVE) return '<p class="legal">The BarChata app for iPhone and Android is coming soon. Your account, Hearts and check-ins carry over.</p>';
    return '<p class="legal">Get the full app: ' + (APP_STORE_LIVE ? '<a href="https://apps.apple.com/app/id6769344926">App Store</a>' : '') + (PLAY_STORE_LIVE ? ' · <a href="https://play.google.com/store/apps/details?id=com.barchata.social">Google Play</a>' : '') + '</p>';
  }

  // Staff code (Nov 25, 2026 - favourite servers): barchata.com/scan/ST-XXXXXXXX is a server's, bartender's or
  // stylist's own QR. Saving them needs the BarChata app (the card, My people and notes live there), so the web
  // page only explains it and opens the app or the store. Nothing about the person is shown here.
  const STAFF_CODE = /^ST-[A-Z0-9]{8}$/i;
  function viewStaffCode(code) {
    const c = String(code).toUpperCase();
    render(header() +
      '<div class="center">' +
        '<div style="font-size:44px;line-height:1">🙌</div>' +
        '<h1>Save your server</h1>' +
        '<p class="sub">This is a BarChata staff code. Open it in the BarChata app to say who looked after you, save them to My people and find them next time.</p>' +
        '<div class="stack" style="width:100%">' +
          '<a class="btn" href="barchata://scan/' + esc(encodeURIComponent(c)) + '">Open in the BarChata app</a>' +
          (APP_STORE_LIVE ? '<a class="btn secondary" href="https://apps.apple.com/app/id6769344926" style="display:flex;align-items:center;justify-content:center;gap:12px">' + STORE_A + 'Get it on the App Store</a>' : '') +
          (PLAY_STORE_LIVE ? '<a class="btn secondary" href="https://play.google.com/store/apps/details?id=com.barchata.social" style="display:flex;align-items:center;justify-content:center;gap:12px">' + STORE_G + 'Get it on Google Play</a>' : '') +
        '</div>' +
        '<p class="legal">Code ' + esc(c) + '. Once you have the app, scan it again with your camera.</p>' +
      '</div>');
  }


  // ------------------------------------------------------------------ gifts (Dec 19, 2026)
  const HEART = '<svg class="gh" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7.5-4.6-10-9.3C.4 8.4 2.2 4.5 6 4.5c2.2 0 3.6 1.2 4.4 2.4.3.4.9.4 1.2 0 .8-1.2 2.2-2.4 4.4-2.4 3.8 0 5.6 3.9 4 7.2C19.5 16.4 12 21 12 21z"/></svg>';
  const GIFT = '<svg class="gi" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5"/></svg>';
  // Gifts switch (Dec 19, 2026): app_settings.gifts_enabled. Off = Send a gift, Ask them to join and the staff
  // redeem panel are hidden; gift links already sent still show (the register can still redeem them).
  let giftsOnP = null;
  const giftsOn = () => (giftsOnP ??= sb.rpc('gifts_on').then(({ data }) => data === true, () => false));
  function viewGiftsPaused() {
    render(header('<a class="iconbtn" href="/app" data-link aria-label="Home">‹</a>') +
      '<div class="center"><div class="gift-badge off">' + GIFT + '</div><h1>Gifts are coming soon</h1><p class="sub">Sending gifts with your Hearts is paused for now. Check back soon.</p>' +
      '<div class="stack" style="width:100%"><a class="btn secondary" href="/app" data-link>Back home</a></div></div>');
  }
  const giftCodeFromPath = () => { const m = location.pathname.match(/^\/g\/([A-Za-z0-9-]{8,12})\/?$/i); return m ? m[1].toUpperCase() : null; };
  const fmtDay = (iso) => new Date(iso).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' });
  const nHearts = (n) => Number(n || 0).toLocaleString('en-CA');
  const venueImg = (v) => '<div class="img"' + (v.logo_url || v.cover_image ? ' style="background-image:url(\'' + esc(v.logo_url || v.cover_image) + '\')">' : '>' + initial(v.name)) + '</div>';

  // The friend's gift page: no account needed.
  async function viewGift(code) {
    loading();
    const { data: g, error } = await sb.rpc('gift_public', { p_code: code });
    if (error || !g || g.status === 'not_found') {
      render(header() + '<div class="center"><div class="gift-badge off">' + GIFT + '</div><h1>Gift not found</h1><p class="sub">Check the link you were sent. A gift code looks like <b>GXK4-9TPM</b>.</p>' +
        '<div class="stack" style="width:100%"><a class="btn secondary" href="/app" data-link>Go to BarChata</a></div></div>');
      return;
    }
    const v = g.venue || {};
    const place = '<div class="card gift-place"><div class="venue">' + venueImg(v) + '<div><div class="name">' + esc(v.name) + '</div><div class="muted">' + esc([v.address, v.city].filter(Boolean).join(', ')) + '</div></div></div>' +
      (v.address ? '<a class="btn secondary" style="height:44px;margin-top:12px" target="_blank" rel="noopener" href="https://maps.google.com/?q=' + encodeURIComponent([v.name, v.address, v.city].filter(Boolean).join(', ')) + '">Directions</a>' : '') + '</div>';
    const what = '<div class="gift-card"><div class="gift-badge">' + GIFT + '</div><div class="gift-what">' + esc(g.title) + '</div>' +
      (g.description ? '<div class="muted">' + esc(g.description) + '</div>' : '') +
      (g.message ? '<blockquote class="gift-note">“' + esc(g.message) + '”<span>— ' + esc(g.from) + '</span></blockquote>' : '') + '</div>';
    let body;
    if (g.status === 'active') {
      body = '<div class="card gift-show"><h2>Show this at ' + esc(v.name) + '</h2><p class="muted" style="margin:4px 0 14px">Staff scan the QR, or type the code.</p>' +
        '<div class="qr">' + qrSvg('https://barchata.com/g/' + g.code) + '</div><div class="gift-code">' + esc(g.code) + '</div>' +
        '<p class="muted">Use it by ' + fmtDay(g.expires_at) + '. One time only.</p></div>';
    } else {
      const why = g.status === 'redeemed' ? 'This gift was used' + (g.redeemed_at ? ' on ' + fmtDay(g.redeemed_at) : '') + '. Cheers!'
        : g.status === 'expired' ? 'This gift expired on ' + fmtDay(g.expires_at) + '.'
          : 'This gift was cancelled by ' + esc(g.from) + '.';
      body = '<div class="card gift-ended"><b>' + why + '</b></div>';
    }
    render(header() + '<div id="giftStaff"></div>' +
      '<p class="gift-kicker">A gift from ' + esc(g.from) + '</p><h1>' + esc(g.to) + ', this one\'s on ' + esc(g.from) + '</h1><div class="gap"></div>' +
      what + '<div class="gap"></div>' + body + '<div class="gap"></div>' + place +
      '<div id="giftStaffHint"></div>' +
      '<p class="legal">Paid for with ' + esc(g.from) + '\'s BarChata Hearts. Alcohol is for guests of legal drinking age; the business may check ID.</p>' +
      '<div class="card gift-join"><b>Earn your own Hearts</b><p class="muted" style="margin:4px 0 12px">Check in at bars and restaurants with BarChata, earn Hearts and send gifts back.</p><a class="btn" href="/join" data-link>Join BarChata free</a></div>' +
      appBanner());
    giftStaffPanel(g.code, g.status, v.name);
  }

  // Staff view (Dec 19, 2026). Staff often scan a guest's gift with their phone's own camera, which opens this
  // page. If the person signed in here is on the business's team (owner, Biz team, or approved staff in My work),
  // they get a Redeem button at the top. Guests never see it; the server checks everything (gift_staff_*).
  async function giftStaffPanel(code, status, venueName) {
    const slot = document.getElementById('giftStaff');
    const hint = document.getElementById('giftStaffHint');
    if (!slot || !(await giftsOn())) return;
    const { data: { session } } = await sb.auth.getSession();
    if (!session) {
      if (hint && status === 'active') {
        hint.innerHTML = '<p class="legal gift-staff-hint">Work at ' + esc(venueName || 'this business') + '? <button type="button" class="linkbtn" id="giftStaffIn">Sign in to redeem it</button></p>';
        document.getElementById('giftStaffIn').onclick = () => {
          try { localStorage.setItem(RETURN, JSON.stringify({ path: '/g/' + code, at: Date.now() })); } catch (e) {}
          go('/app?mode=signin');
        };
      }
      return;
    }
    const { data: s, error } = await sb.rpc('gift_staff_lookup', { p_code: code });
    if (error || !s || !s.can_redeem) return;
    const at = (s.redeem_at && s.redeem_at.name) || venueName || 'your business';
    if (s.status === 'active') {
      slot.innerHTML = '<div class="gift-staff"><div class="gift-staff-top"><span class="gift-staff-tag">Staff · ' + esc(at) + '</span></div>' +
        '<b class="gift-staff-title">Hand ' + esc(s.to) + ' their ' + esc(s.title) + '?</b>' +
        '<p class="muted">You work here, so you can redeem this gift. Guests don\'t see this.</p>' +
        '<button type="button" class="btn" id="giftRedeem">' + GIFT + ' Redeem gift</button><p class="gift-staff-err" id="giftStaffErr"></p></div><div class="gap"></div>';
      const b = document.getElementById('giftRedeem');
      b.onclick = async () => {
        b.disabled = true; b.textContent = 'Redeeming…';
        const { error: e2 } = await sb.rpc('gift_staff_redeem', { p_code: code });
        if (e2) {
          b.disabled = false; b.innerHTML = GIFT + ' Redeem gift';
          document.getElementById('giftStaffErr').textContent = e2.message || 'Could not redeem it. Try again.';
          return;
        }
        if (navigator.vibrate) navigator.vibrate([40, 40, 80]);
        viewGift(code);
      };
      return;
    }
    if (s.status === 'redeemed' && s.can_undo) {
      slot.innerHTML = '<div class="gift-staff is-done"><span class="gift-staff-check">✓</span>' +
        '<b class="gift-staff-title">Redeemed. Hand ' + esc(s.to) + ' their ' + esc(s.title) + '.</b>' +
        '<p class="muted">' + esc(s.from) + ' gets a note that it was used. Tapped by mistake? You can undo for 10 minutes.</p>' +
        '<button type="button" class="btn secondary" id="giftUndo">Undo</button><p class="gift-staff-err" id="giftStaffErr"></p></div><div class="gap"></div>';
      const u = document.getElementById('giftUndo');
      u.onclick = async () => {
        u.disabled = true; u.textContent = 'Undoing…';
        const { error: e3 } = await sb.rpc('gift_staff_undo', { p_code: code });
        if (e3) { u.disabled = false; u.textContent = 'Undo'; document.getElementById('giftStaffErr').textContent = e3.message || 'Could not undo it.'; return; }
        viewGift(code);
      };
    }
  }

  // Send a gift: pick a business where you have Hearts, one of its rewards, who it's for.
  async function viewSendGift(session, picked) {
    loading();
    const [{ data: places, error }, { data: mine }] = await Promise.all([sb.rpc('gift_places'), sb.rpc('gift_mine')]);
    if (error) { render(header() + '<div class="center"><h1>Something went wrong</h1><p class="sub">' + esc(error.message) + '</p><a class="btn secondary" href="/gift" data-link>Try again</a></div>'); return; }
    // Dec 19, 2026: say up front when no gift at a place fits your Hearts, instead of failing on Send.
    const canGift = (p) => p.rewards.some((r) => r.can_send);
    const cheapest = (p) => Math.min.apply(null, p.rewards.map((r) => r.hearts_cost));
    const shortBy = (p) => Math.max(0, cheapest(p) - p.hearts);
    const list = (places || []).slice().sort((a, b) => Number(canGift(b)) - Number(canGift(a)));
    const place = picked ? list.find((p) => p.venue_id === picked) : list.length === 1 ? list[0] : null;
    let main;
    if (!list.length) {
      main = '<div class="card"><h2>No Hearts to gift yet</h2><p class="muted" style="margin-top:6px">Gifts come from Hearts you\'ve earned at a business that has rewards. Check in, scan receipts and earn Hearts first.</p>' +
        '<a class="btn secondary" style="margin-top:14px" href="/gift/ask" data-link>Want a place on BarChata? Ask them to join</a></div>';
    } else if (!place) {
      main = '<h2 style="margin-bottom:10px">Where is the gift for?</h2><div class="stack">' + list.map((p) =>
        '<button class="card gift-pick' + (canGift(p) ? '' : ' short') + '" data-place="' + esc(p.venue_id) + '"><div class="venue">' + venueImg(p) + '<div style="text-align:left"><div class="name">' + esc(p.name) + '</div><div class="muted">' + (canGift(p) ? esc(p.city || '') : 'Needs ' + nHearts(shortBy(p)) + ' more Hearts for a gift') + '</div></div></div>' +
        '<span class="gift-h">' + HEART + nHearts(p.hearts) + '</span></button>').join('') +
        '<a class="card gift-askrow" href="/gift/ask" data-link><span class="gift-askico">+</span><span><b>Somewhere else?</b><small>Ask a place that isn\'t on BarChata to join</small></span><span class="chev">›</span></a></div>';
    } else {
      main = (list.length > 1 ? '<button class="btn ghost" data-place="" style="width:auto;padding:0">‹ All places</button>' : '') +
        '<div class="card"><div class="venue">' + venueImg(place) + '<div><div class="name">' + esc(place.name) + '</div><div class="muted">You have ' + HEART + nHearts(place.hearts) + ' Hearts here</div></div></div></div><div class="gap"></div>' +
        '<form id="gf" class="stack"><h2>Pick the gift</h2><div class="stack">' + place.rewards.map((r, i) =>
          '<label class="gift-opt' + (r.can_send ? '' : ' off') + '"><input type="radio" name="rw" value="' + esc(r.id) + '"' + (r.can_send ? '' : ' disabled') + (i === place.rewards.findIndex((x) => x.can_send) ? ' checked' : '') + '>' +
          '<span><b>' + esc(r.title) + '</b>' + (r.description ? '<small>' + esc(r.description) + '</small>' : '') + (r.can_send ? '' : '<small>Needs ' + nHearts(r.hearts_cost - place.hearts) + ' more Hearts</small>') + '</span>' +
          '<em>' + HEART + nHearts(r.hearts_cost) + '</em></label>').join('') + '</div>' +
        (canGift(place) ? '' : '<div class="gift-need"><div class="gift-need-ico">' + HEART + '</div><b>Not enough Hearts here yet</b>' +
          '<p>You have <strong>' + HEART + nHearts(place.hearts) + '</strong> at ' + esc(place.name) + '. The smallest gift is <strong>' + HEART + nHearts(cheapest(place)) + '</strong>, so you need ' + nHearts(shortBy(place)) + ' more.</p>' +
          '<p class="gift-need-tip">Earn Hearts at ' + esc(place.name) + ': check in when you visit, scan your receipt, or ask staff to add you to your bill.</p>' +
          (list.length > 1 ? '<button type="button" class="btn secondary" data-place="">Choose another place</button>' : '<a class="btn secondary" href="/app" data-link>Back home</a>') + '</div></form>') +
        (!canGift(place) ? '' : '<div class="field"><label for="gto">Who is it for?</label><input id="gto" maxlength="60" autocomplete="off" placeholder="Their first name"></div>' +
        '<div class="field"><label for="gmsg">A note (optional)</label><textarea id="gmsg" maxlength="200" rows="3" placeholder="Happy birthday! First round is on me."></textarea></div>' +
        '<p class="err" id="ge"></p><button class="btn" id="gsend">' + GIFT + ' Send the gift</button>' +
        '<p class="muted" style="text-align:center">The Hearts come off now. You get a link to text, WhatsApp or email them. Unused after 90 days? Your Hearts come back.</p></form>');
    }
    if (place) main += '<a class="linkbtn ask-add ask-else" href="/gift/ask" data-link>+ Somewhere else? Ask a place to join</a>';
    const gifts = (mine || []).slice(0, 20);
    const pill = (st) => '<span class="pill gift-st ' + st + '">' + ({ active: 'Waiting', redeemed: 'Used', expired: 'Expired', cancelled: 'Cancelled' }[st] || st) + '</span>';
    const sent = gifts.length ? '<div class="gap"></div><div class="card"><h2 style="margin-bottom:6px">Gifts you sent</h2>' + gifts.map((g) =>
      '<div class="row"><div><div class="t">' + esc(g.title) + ' for ' + esc(g.to) + '</div><div class="muted">' + esc(g.venue && g.venue.name) + ' · ' + fmtDay(g.created_at) + '</div></div>' +
      '<div class="gift-row-act">' + pill(g.status) + (g.status === 'active' ? '<button class="linkbtn" data-share="' + esc(g.url) + '" data-to="' + esc(g.to) + '" data-title="' + esc(g.title) + '">Share</button><button class="linkbtn danger" data-cancel="' + esc(g.code) + '">Cancel</button>' : '') + '</div></div>').join('') + '</div>' : '';
    render(header('<a class="iconbtn" href="/app" data-link aria-label="Home">‹</a>') +
      '<h1>Send a gift</h1><p class="sub">Treat a friend to a drink or a bite with your Hearts. They don\'t need the app.</p><div class="gap"></div>' + main + sent + appBanner());

    document.querySelectorAll('[data-place]').forEach((b) => { b.onclick = (e) => { e.preventDefault(); viewSendGift(session, b.dataset.place || null); }; });
    document.querySelectorAll('[data-share]').forEach((b) => { b.onclick = () => shareGift(b.dataset.share, b.dataset.to, b.dataset.title); });
    document.querySelectorAll('[data-cancel]').forEach((b) => {
      b.onclick = async () => {
        if (!confirm('Cancel this gift? The link stops working and your Hearts come back.')) return;
        b.disabled = true;
        const { data, error: e2 } = await sb.rpc('gift_cancel', { p_code: b.dataset.cancel });
        if (e2) { toast(e2.message); b.disabled = false; return; }
        toast('Gift cancelled · ' + nHearts(data.hearts_back) + ' Hearts back');
        viewSendGift(session, picked);
      };
    });
    const f = document.getElementById('gf');
    if (!f || !document.getElementById('gsend')) return;
    f.onsubmit = async (e) => {
      e.preventDefault();
      const err = document.getElementById('ge');
      const rw = (f.querySelector('input[name=rw]:checked') || {}).value;
      const to = document.getElementById('gto').value.trim();
      if (!rw) { err.textContent = 'Pick a gift you have enough Hearts for.'; return; }
      if (!to) { err.textContent = 'Who is it for? Add their name.'; document.getElementById('gto').focus(); return; }
      const btn = document.getElementById('gsend'); btn.disabled = true; btn.textContent = 'Sending…';
      const { data, error: e3 } = await sb.rpc('gift_send', { p_venue: place.venue_id, p_reward: rw, p_to_name: to, p_message: document.getElementById('gmsg').value });
      if (e3) { err.textContent = e3.message; btn.disabled = false; btn.innerHTML = GIFT + ' Send the gift'; return; }
      viewGiftSent(session, data);
    };
  }

  // Ask a place to join (Dec 19, 2026), gifts step 2. Search BarChata listings + open data, or type a name.
  // Each ask is one request (place_ask_join). The sales team sees the most-asked places and reaches out;
  // nothing is sent to the business automatically. When the place joins, everyone who asked is told.
  function viewAskPlace() {
    render(header('<a class="iconbtn" href="/gift" data-link aria-label="Back">‹</a>') +
      '<h1>Ask a place to join</h1><p class="sub">Want to send a gift or earn Hearts somewhere that isn\'t on BarChata? Ask them to join. Our team reaches out, and we tell you when they\'re on.</p>' +
      '<div id="askDone"></div>' +
      '<div class="field"><label for="askQ">Find the place</label><input id="askQ" autocomplete="off" placeholder="Bar, restaurant or shop name"></div>' +
      '<p class="err" id="askErr"></p><div id="askList" class="ask-list"></div><div id="askManual"></div>' +
      '<p class="legal">Your name is never shared. Our team only sees how many guests asked for a place.</p>');
    const input = document.getElementById('askQ');
    const list = document.getElementById('askList');
    const errEl = document.getElementById('askErr');
    const manualEl = document.getElementById('askManual');
    let seq = 0; let timer = null; let hits = [];
    const done = (name, asks) => {
      document.getElementById('askDone').innerHTML = '<div class="ask-done"><span class="ask-check">✓</span><div><b>You asked ' + esc(name) + ' to join</b><span>' +
        (asks > 1 ? asks + ' people want them on BarChata. ' : '') + 'We\'ll tell you when they\'re on.</span></div></div>';
      window.scrollTo(0, 0);
    };
    const ask = async (args, btn) => {
      errEl.textContent = '';
      if (btn) { btn.disabled = true; btn.textContent = '…'; }
      const { data, error } = await sb.rpc('place_ask_join', Object.assign({ p_source: 'gift' }, args));
      if (error) { errEl.textContent = error.message; if (btn) { btn.disabled = false; btn.textContent = 'Ask'; } return null; }
      if (data && data.on_barchata) { errEl.textContent = (data.name || 'That place') + ' is already on BarChata.'; if (btn) btn.remove(); return null; }
      done(data.name, data.asks || 1);
      return data;
    };
    const paint = (q) => {
      if (!hits.length) { list.innerHTML = '<p class="muted ask-none">No places found for "' + esc(q) + '".</p>'; }
      else list.innerHTML = hits.map((h, i) =>
        '<div class="ask-row"><span class="ask-tile">' + esc((h.name || '?').trim().charAt(0).toUpperCase()) + '</span>' +
        '<span class="ask-main"><b>' + esc(h.name) + '</b><small>' + esc([h.address, h.city].filter(Boolean).join(' · ')) + '</small></span>' +
        (h.on_barchata ? '<span class="pill ask-on">On BarChata</span>'
          : h.asked ? '<span class="pill ask-asked">✓ Asked</span>'
            : '<button type="button" class="ask-btn" data-i="' + i + '">Ask</button>') + '</div>').join('');
      list.querySelectorAll('[data-i]').forEach((b) => {
        b.onclick = async () => {
          const h = hits[Number(b.dataset.i)];
          const r = await ask(h.kind === 'open' ? { p_open_place: h.id } : { p_venue: h.id }, b);
          if (r) { h.asked = true; paint(q); }
        };
      });
      manualEl.innerHTML = '<button type="button" class="linkbtn ask-add" id="askAdd">+ Not in the list? Add it by name</button>';
      document.getElementById('askAdd').onclick = () => {
        manualEl.innerHTML = '<div class="card stack ask-form"><div class="field"><label for="askName">The place\'s name</label><input id="askName" maxlength="80" placeholder="e.g. Joe\'s Pub"></div>' +
          '<div class="field"><label for="askCity">City</label><input id="askCity" maxlength="60" placeholder="e.g. Toronto"></div>' +
          '<button type="button" class="btn" id="askSend">Ask them to join</button></div>';
        const nm = document.getElementById('askName'); nm.value = input.value.trim(); nm.focus();
        document.getElementById('askSend').onclick = async () => {
          if (nm.value.trim().length < 2) { errEl.textContent = 'Type the place\'s name.'; return; }
          const btn = document.getElementById('askSend'); btn.disabled = true; btn.textContent = 'Asking…';
          const r = await ask({ p_name: nm.value.trim(), p_city: document.getElementById('askCity').value.trim() || null }, null);
          if (r) { manualEl.innerHTML = ''; } else { btn.disabled = false; btn.textContent = 'Ask them to join'; }
        };
      };
    };
    const search = async () => {
      const q = input.value.trim(); const my = ++seq;
      if (q.length < 2) { list.innerHTML = ''; manualEl.innerHTML = ''; return; }
      list.innerHTML = '<p class="muted ask-none">Searching…</p>';
      const { data, error } = await sb.rpc('place_join_search', { p_q: q });
      if (my !== seq) return;
      if (error) { errEl.textContent = error.message; list.innerHTML = ''; return; }
      errEl.textContent = ''; hits = data || []; paint(q);
    };
    input.oninput = () => { clearTimeout(timer); timer = setTimeout(search, 300); };
    input.focus();
  }

  function giftText(url, to, title) {
    return 'Hey ' + to + '! I sent you a gift on BarChata: ' + title + '. Show this at the bar: ' + url;
  }
  async function shareGift(url, to, title) {
    const text = giftText(url, to, title);
    if (navigator.share) { try { await navigator.share({ title: 'A gift for you', text }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(text); toast('Copied. Paste it in a text or chat.'); } catch (e) { prompt('Copy this and send it:', text); }
  }

  function viewGiftSent(session, g) {
    const text = giftText(g.url, g.to, g.title);
    render(header() +
      '<div class="center" style="min-height:auto;padding-top:10px"><div class="gift-badge">' + GIFT + '</div><h1>Gift ready for ' + esc(g.to) + '</h1>' +
      '<p class="sub">' + esc(g.title) + ' at ' + esc(g.venue && g.venue.name) + '. Send them the link: it opens on any phone, no app needed.</p></div><div class="gap"></div>' +
      '<div class="card"><div class="gift-link">' + esc(g.url) + '</div><div class="gap" style="height:12px"></div><div class="stack">' +
        '<button class="btn" id="gshare">Share the gift</button>' +
        '<div class="gift-ways"><a class="btn secondary" href="sms:?&body=' + encodeURIComponent(text) + '">Text</a>' +
        '<a class="btn secondary" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(text) + '">WhatsApp</a>' +
        '<a class="btn secondary" href="mailto:?subject=' + encodeURIComponent('A gift for you on BarChata') + '&body=' + encodeURIComponent(text) + '">Email</a></div>' +
        '<button class="btn ghost" id="gcopy">Copy the link</button></div></div>' +
      '<p class="legal">' + nHearts(g.hearts_left) + ' Hearts left at ' + esc(g.venue && g.venue.name) + '. The gift works until ' + fmtDay(g.expires_at) + '; unused, your Hearts come back.</p>' +
      '<div class="stack"><a class="btn secondary" href="/gift" data-link>Send another gift</a></div>');
    document.getElementById('gshare').onclick = () => shareGift(g.url, g.to, g.title);
    document.getElementById('gcopy').onclick = async () => { try { await navigator.clipboard.writeText(g.url); toast('Link copied'); } catch (e) { prompt('Copy the link:', g.url); } };
  }

  // ------------------------------------------------------------------ router
  // Email unsubscribe (link in the footer of BarChata tips emails). Works signed in or out.
  async function viewUnsub(token) {
    loading();
    let ok = false;
    try {
      const r = await fetch(cfg.url + '/functions/v1/member-emails', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'unsubscribe', t: token }) });
      ok = !!(await r.json()).ok;
    } catch (x) {}
    render(header() + '<div class="center"><h1>' + (ok ? 'You\'re unsubscribed' : 'Link expired') + '</h1><p class="sub">' +
      (ok ? 'You won\'t get BarChata tips and offers by email any more. Account emails (like password resets) still arrive.' : 'This unsubscribe link is not valid any more. If you keep getting emails, reply to one and we\'ll sort it out.') +
      '</p><div class="stack" style="width:100%"><a class="btn secondary" href="/app" data-link>Go to BarChata</a></div></div>');
  }

  // One-click unsubscribe for BarChata news, venue campaign and BarStock follow-up emails
  // (link in those email footers: /app?stop=<token>). Works signed in or out.
  async function viewStop(token) {
    const esc = (x) => String(x == null ? '' : x).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const call = async (action) => {
      try {
        const r = await fetch(cfg.url + '/functions/v1/email-unsubscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: action, t: token }) });
        return await r.json();
      } catch (x) { return { ok: false }; }
    };
    const show = (res) => {
      if (!res || !res.ok) {
        render(header() + '<div class="center"><h1>Link expired</h1><p class="sub">This unsubscribe link is not valid any more. If you keep getting emails, reply to one and we\'ll sort it out.</p><div class="stack" style="width:100%"><a class="btn secondary" href="/app" data-link>Go to BarChata</a></div></div>');
        return;
      }
      const what = esc(res.label || 'These emails');
      if (res.unsubscribed) {
        render(header() + '<div class="center"><h1>You\'re unsubscribed</h1><p class="sub">You won\'t get any more of these: <b>' + what + '</b>. Account emails (like password resets and receipts) still arrive.</p>' +
          '<div class="stack" style="width:100%"><button class="btn secondary" id="resub">Oops, keep sending them</button><a class="btn secondary" href="/app" data-link>Go to BarChata</a></div></div>');
        const b = document.getElementById('resub');
        if (b) b.onclick = async () => { b.disabled = true; b.textContent = 'One moment…'; show(await call('resubscribe')); };
      } else {
        render(header() + '<div class="center"><h1>Stop these emails?</h1><p class="sub"><b>' + what + '</b></p>' +
          '<div class="stack" style="width:100%"><button class="btn" id="unsub">Unsubscribe</button><a class="btn secondary" href="/app" data-link>Keep getting them</a></div></div>');
        const b = document.getElementById('unsub');
        if (b) b.onclick = async () => { b.disabled = true; b.textContent = 'One moment…'; show(await call('unsubscribe')); };
      }
    };
    loading();
    show(await call('info'));
  }


  // ------------------------------------------------------------------ waitlist (Dec 20, 2026)
  // barchata.com/w/<code>: a guest's spot on a business's waitlist (from the text or email). No account needed:
  // the 10-character code is the key. Shows their place and wait, "your table is ready", I'm on my way, leave.
  // barchata.com/wl/<code>: join a business's waitlist from the QR at its door. Server: wait_* functions.
  const waitSpotFromPath = () => { const m = location.pathname.match(/^\/w\/([A-Za-z0-9]{10})\/?$/); return m ? m[1].toUpperCase() : null; };
  const waitJoinFromPath = () => { const m = location.pathname.match(/^\/wl\/([A-Za-z0-9]{6,12})\/?$/); return m ? m[1].toUpperCase() : null; };
  const WAIT_LAST = 'bc_wait_spot';
  let waitTimer = null;
  const stopWaitTimer = () => { if (waitTimer) { clearInterval(waitTimer); waitTimer = null; } };
  const clockTime = (iso) => new Date(iso).toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' });
  const minsAgo = (iso) => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  const waitPlace = (v) => '<div class="card"><div class="venue">' + venueImg(v) + '<div><div class="name">' + esc(v.name) + '</div><div class="muted">' + esc([v.address, v.city].filter(Boolean).join(', ')) + '</div></div></div>' +
    '<div class="wait-place-acts">' +
    (v.address ? '<a class="btn secondary" target="_blank" rel="noopener" href="https://maps.google.com/?q=' + encodeURIComponent([v.name, v.address, v.city].filter(Boolean).join(', ')) + '">Directions</a>' : '') +
    (v.phone ? '<a class="btn secondary" href="tel:' + esc(String(v.phone).replace(/[^\d+]/g, '')) + '">Call</a>' : '') + '</div></div>';
  const CLOCK_I = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>';
  const BELL_I = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/><path d="M4 2C2.8 3.7 2 5.7 2 8"/><path d="M22 8c0-2.3-.8-4.3-2-6"/></svg>';
  const CHECK_I = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';

  // Walk-in line (Dec 28, 2026): every business but food and drink. Same page and server, in words that fit a barber or a clinic.
  const LINE_PLACE = { barber: 'Chair', salon: 'Station', spa: 'Room', tattoo: 'Station', auto: 'Bay', health: 'Room', pets: 'Table', fun: 'Lane', stays: 'Room', office: 'Desk', gym: 'Room' };
  const linePlace = (t, w) => String((w && w.place) || LINE_PLACE[t] || 'Spot').toLowerCase();
  const waitMins = (m) => (m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) : ''));

  async function viewWaitSpot(code, quiet) {
    if (!quiet) loading();
    const { data: w, error } = await sb.rpc('wait_guest_status', { p_code: code });
    if (waitSpotFromPath() !== code) return; // they moved on while this loaded
    if (error || !w) {
      stopWaitTimer();
      render(header() + '<div class="center"><div class="wait-badge off">' + CLOCK_I + '</div><h1>Spot not found</h1><p class="sub">Check the link in your text. If you just joined, ask the host.</p>' +
        '<div class="stack" style="width:100%"><a class="btn secondary" href="/app" data-link>Go to BarChata</a></div></div>');
      return;
    }
    try { localStorage.setItem(WAIT_LAST, JSON.stringify({ code, at: Date.now() })); } catch (e) {}
    const v = w.venue || {};
    const live = w.status === 'waiting' || w.status === 'notified';
    const plain = !!w.plain;
    const place = linePlace(w.type, w.words);
    const party = plain ? [w.service, w.staff ? 'with ' + w.staff : ''].filter(Boolean).map(esc).join(' ') : w.party_size + (w.party_size === 1 ? ' guest' : ' guests');
    let main;
    if (w.status === 'notified') {
      const left = Math.max(0, (w.hold_minutes || 10) - minsAgo(w.notified_at));
      main = '<div class="wait-card is-ready"><div class="wait-badge ready">' + BELL_I + '</div>' +
        '<p class="wait-kicker">' + esc(v.name) + '</p><h1>' + (plain ? 'It\'s your turn!' : 'Your table is ready!') + '</h1>' +
        '<p class="sub">' + (left > 0 ? 'Please ' + (plain ? 'come in' : 'see the host') + ' within <b>' + left + ' min</b>.' : 'Please ' + (plain ? 'come in' : 'see the host') + ' now.') + '</p>' +
        (w.on_my_way ? '<div class="wait-ok">' + CHECK_I + ' They know you\'re on your way</div>' : '<button type="button" class="btn" id="waitWay">I\'m on my way</button>') + '</div>';
    } else if (w.status === 'waiting') {
      const est = w.est_min || 0;
      main = '<div class="wait-card"><p class="wait-kicker">You\'re ' + (plain ? 'in line' : 'on the list') + ' at ' + esc(v.name) + '</p>' +
        '<div class="wait-big"><span>' + (w.position || 1) + '</span><small>' + (w.position === 1 ? 'You\'re next' : 'in line') + '</small></div>' +
        '<div class="wait-est">' + CLOCK_I + (est > 0 ? ' About <b>' + waitMins(est) + '</b>' : ' <b>Any minute now</b>') + '</div>' +
        '<p class="muted">' + esc(w.name ? w.name + ' · ' : '') + (party ? party + ' · ' : '') + 'joined at ' + clockTime(w.joined_at) + '</p>' +
        '<p class="muted wait-hint">' + (plain ? 'We\'ll tell you when it\'s your turn.' : 'We\'ll text you when your table is ready.') + ' Keep this page open to watch your place.</p></div>';
    } else if (w.status === 'seated') {
      main = '<div class="wait-card is-done"><div class="wait-badge ok">' + CHECK_I + '</div><h1>Enjoy!</h1><p class="sub">' + (plain ? 'You\'re up' + (w.table ? ' at ' + esc(place) + ' ' + esc(w.table) : '') : 'You\'re seated' + (w.table ? ' at table ' + esc(w.table) : '')) + '.</p></div>';
    } else {
      main = '<div class="wait-card is-done"><div class="wait-badge off">' + CLOCK_I + '</div><h1>You\'re ' + (plain ? 'out of the line' : 'off the list') + '</h1>' +
        '<p class="sub">' + (w.status === 'left' ? 'You left the ' + (plain ? 'line.' : 'waitlist.') : w.status === 'no_show' ? (plain ? 'We couldn\'t find you when it was your turn, so we took the next person.' : 'We couldn\'t find you when your table was ready, so it went to the next guest.') : plain ? 'They took you out of the line. Ask at the counter if that\'s a mistake.' : 'The host took you off the list.') + '</p>' +
        (w.rejoin ? '<a class="btn" href="/wl/' + esc(w.rejoin) + '" data-link>Join again</a>' : '') + '</div>';
    }
    render(header() + main + '<div class="gap"></div>' +
      (w.note && live ? '<div class="card wait-note">' + esc(w.note) + '</div><div class="gap"></div>' : '') +
      waitPlace(v) +
      (live ? '<button type="button" class="btn ghost" id="waitLeave">Can\'t make it? Leave the ' + (plain ? 'line' : 'list') + '</button>' : '') +
      '<p class="legal">' + (plain ? 'Line by BarChata.' : 'Waitlist by BarChata. Your number is only used for this visit\'s updates.') + '</p>' + (live ? '' : appBanner()));
    const way = document.getElementById('waitWay');
    if (way) way.onclick = async () => {
      way.disabled = true; way.textContent = 'Telling them…';
      const { error: e2 } = await sb.rpc('wait_guest_action', { p_code: code, p_action: 'on_my_way' });
      if (e2) { toast(e2.message || 'Try again'); way.disabled = false; way.textContent = 'I\'m on my way'; return; }
      viewWaitSpot(code, true);
    };
    const leave = document.getElementById('waitLeave');
    if (leave) leave.onclick = async () => {
      if (!confirm('Leave the ' + (plain ? 'line' : 'waitlist') + ' at ' + (v.name || 'this place') + '?')) return;
      leave.disabled = true;
      const { error: e3 } = await sb.rpc('wait_guest_action', { p_code: code, p_action: 'leave' });
      if (e3) { toast(e3.message || 'Try again'); leave.disabled = false; return; }
      viewWaitSpot(code, true);
    };
    // a heads-up on this screen when the table is ready
    if (w.status === 'notified' && viewWaitSpot._last === 'waiting') {
      try { if (navigator.vibrate) navigator.vibrate([200, 100, 200, 100, 400]); } catch (e) {}
    }
    viewWaitSpot._last = w.status;
    document.title = w.status === 'notified' ? (plain ? 'It\'s your turn! · ' : 'Your table is ready! · ') + (v.name || 'BarChata') : (v.name ? v.name + (plain ? ' line' : ' waitlist') : 'BarChata');
    stopWaitTimer();
    if (live) waitTimer = setInterval(() => { if (document.visibilityState === 'visible') viewWaitSpot(code, true); }, 20000);
  }

  // I'm here (Dec 28, 2026): barchata.com/here/<booking ref>, the button in a booking email. One tap tells the business they
  // walked in (its register chimes), or that they're running late. Server: here_info, here_act, here_door.
  const hereFromPath = () => { const m = location.pathname.match(/^\/here\/([A-Za-z0-9-]{10,24})\/?$/); return m ? m[1].toUpperCase() : null; };
  const hereClock = (t, add) => { const x = String(t).split(':').map(Number), m = x[0] * 60 + x[1] + (add || 0), h = Math.floor(m / 60) % 24; return ((h + 11) % 12 + 1) + ':' + String(m % 60).padStart(2, '0') + (h < 12 ? ' AM' : ' PM'); };
  const hereDay = (d) => new Date(d + 'T12:00:00').toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' });
  // ref = null when they came through the door QR: no undo and no "running late" there
  function hereHtml(h, ref) {
    const v = h.venue || {}, name = esc(v.name || 'your booking');
    const about = [h.what, h.with ? 'with ' + h.with : '', h.party > 1 ? 'party of ' + h.party : ''].filter(Boolean).join(' ');
    const slot = '<p class="here-slot"><b>' + hereClock(h.time) + '</b>' + (about ? '<span>' + esc(about) + '</span>' : '') + '</p>';
    const done = (t, sub) => '<div class="wait-card is-done"><p class="wait-kicker">' + name + '</p><h1>' + t + '</h1><p class="sub">' + sub + '</p></div>';
    if (h.state === 'here') return '<div class="wait-card is-ready"><div class="wait-badge ok">' + CHECK_I + '</div><p class="wait-kicker">' + name + '</p><h1>They know you\'re here</h1>' +
      '<p class="sub">' + (h.busy ? esc(h.with) + ' is finishing up with someone. Have a seat.' : h.with ? 'Have a seat. ' + esc(h.with) + ' will come and get you.' : 'Have a seat. Someone will be right with you.') + '</p>' + slot +
      (ref && h.mine ? '<button type="button" class="linkbtn" id="hereUndo">Not here yet? Undo</button>' : '') + '</div>';
    if (h.state === 'in') return done('Enjoy!', h.spot ? 'You\'re all set at ' + esc(h.spot) + '.' : 'You\'re all set.');
    if (h.state === 'done') return done('Thanks for coming in', 'This visit is finished. See you next time.');
    if (h.state === 'cancelled') return done('This booking was cancelled', 'Call ' + name + ' if that\'s not right.');
    if (h.state === 'missed' || h.state === 'past') return done('This booking has passed', 'It was for ' + hereDay(h.date) + ' at ' + hereClock(h.time) + '. Talk to ' + name + ' to book again.');
    if (h.state === 'early') return '<div class="wait-card"><p class="wait-kicker">' + name + '</p><h1>See you ' + (h.until < 1440 && h.until > 0 ? 'soon' : esc(hereDay(h.date).split(',')[0])) + '</h1>' + slot +
      '<p class="muted wait-hint">' + esc(hereDay(h.date)) + '. ' + (h.on ? 'You can check in here from 2 hours before.' : 'Tell the front desk when you arrive.') + '</p></div>';
    if (h.state === 'asked') return done('Not confirmed yet', 'Please talk to the front desk about your ' + hereClock(h.time) + ' request.');
    // due today
    if (!h.on) return '<div class="wait-card"><p class="wait-kicker">' + name + '</p><h1>Your booking today</h1>' + slot + '<p class="muted wait-hint">Tell the front desk when you arrive.</p></div>';
    return '<div class="wait-card"><p class="wait-kicker">' + name + '</p>' + slot +
      '<button type="button" class="btn here-go" id="hereGo">I\'m here</button><p class="muted wait-hint">Tap when you walk in. They\'ll know right away.</p></div>' +
      '<div class="here-late"><b>' + (h.late ? 'You said ' + h.late + ' min late' : 'Running late?') + '</b><div>' + [5, 10, 15, 20, 30].map((n) => '<button type="button" data-late="' + n + '" aria-pressed="' + (h.late === n) + '"' + (h.late === n ? ' class="on"' : '') + '>' + n + ' min</button>').join('') + '</div>' +
      (h.late ? '<p class="muted">They\'re expecting you around ' + hereClock(h.time, h.late) + '. <button type="button" class="linkbtn" data-late="0">I\'m on time after all</button></p>' : '') + '</div>';
  }
  async function viewHere(ref, quiet) {
    if (!quiet) loading();
    const { data: h, error } = await sb.rpc('here_info', { p_ref: ref });
    if (hereFromPath() !== ref) return;
    if (error && quiet) return; // a blip while waiting: keep what's on screen
    if (error || !h) {
      stopWaitTimer();
      render(header() + '<div class="center"><div class="wait-badge off">' + CLOCK_I + '</div><h1>Booking not found</h1><p class="sub">Check the link in your email, or tell the front desk you\'re here.</p></div>');
      return;
    }
    const paint = (x) => {
      render(header() + hereHtml(x, ref) + '<div class="gap"></div>' + waitPlace(x.venue || {}) + appBanner());
      const act = async (b, what, min) => {
        document.querySelectorAll('#hereGo,#hereUndo,[data-late]').forEach((y) => { y.disabled = true; });
        const { data, error: e } = await sb.rpc('here_act', { p_ref: ref, p_do: what, p_minutes: min == null ? null : min });
        if (e || !data) { toast((e && e.message) || 'That didn\'t work. Tell the front desk you\'re here.'); paint(x); return; }
        paint(data);
      };
      const goB = document.getElementById('hereGo'), un = document.getElementById('hereUndo');
      if (goB) goB.onclick = () => act(goB, 'here');
      if (un) un.onclick = () => act(un, 'undo');
      document.querySelectorAll('[data-late]').forEach((b) => { b.onclick = () => act(b, 'late', Number(b.dataset.late)); });
      stopWaitTimer();
      if (x.state === 'here' || x.state === 'now') waitTimer = setInterval(() => { if (document.visibilityState === 'visible') viewHere(ref, true); }, 30000);
    };
    paint(h);
  }
  // At the door with a booking: the mobile or email they booked with
  function hereAsk(code, v, back) {
    render(header() + '<p class="wait-kicker">' + esc(v.name) + '</p><h1>Check in</h1><p class="sub">Enter the mobile number or email you booked with.</p><div class="gap"></div>' +
      '<form class="stack" id="hdForm" novalidate><div class="field"><label for="hdQ">Mobile or email</label><input id="hdQ" type="text" inputmode="email" autocomplete="tel" autocapitalize="off" maxlength="160" placeholder="416 555 0199"></div>' +
      '<p class="err" id="hdErr" role="alert"></p><button type="submit" class="btn here-go" id="hdGo">I\'m here</button></form>' +
      (back ? '<div class="gap"></div><button type="button" class="linkbtn" id="hdBack">No booking? ' + esc(back.text) + '</button>' : '') + '<div class="gap"></div>' + waitPlace(v));
    if (back) document.getElementById('hdBack').onclick = back.go;
    document.getElementById('hdQ').focus();
    document.getElementById('hdForm').onsubmit = async (e) => {
      e.preventDefault();
      const $e = document.getElementById('hdErr'), q = document.getElementById('hdQ').value.trim(), b = document.getElementById('hdGo');
      $e.textContent = '';
      if (!q) { $e.textContent = 'Enter the mobile number or email you booked with'; return; }
      b.disabled = true; b.textContent = 'Checking…';
      const { data: h, error } = await sb.rpc('here_door', { p_code: code, p_contact: q });
      if (error || !h || !h.found) { b.disabled = false; b.textContent = 'I\'m here'; $e.textContent = (error && error.message) || 'We don\'t see a booking today with that. Try the other one, or tell the person at the counter.'; return; }
      render(header() + hereHtml(h, null) + '<div class="gap"></div>' + waitPlace(v) + appBanner());
    };
  }

  async function viewWaitJoin(code) {
    loading();
    const { data: j, error } = await sb.rpc('wait_join_info', { p_code: code });
    if (error || !j) {
      render(header() + '<div class="center"><div class="wait-badge off">' + CLOCK_I + '</div><h1>Link not valid</h1><p class="sub">This waitlist link has changed. Ask the host for the new one.</p>' +
        '<div class="stack" style="width:100%"><a class="btn secondary" href="/app" data-link>Go to BarChata</a></div></div>');
      return;
    }
    const v = j.venue || {};
    // already on this list from this phone? go straight to the spot
    try {
      const last = JSON.parse(localStorage.getItem(WAIT_LAST) || 'null');
      if (last && Date.now() - last.at < 4 * 3600 * 1000) {
        const { data: w } = await sb.rpc('wait_guest_status', { p_code: last.code });
        if (w && (w.status === 'waiting' || w.status === 'notified') && w.venue && w.venue.name === v.name) { go('/w/' + last.code); return; }
      }
    } catch (e) {}
    const L = j.line || null; // a walk-in line: what they'd like instead of how many people
    // the sign is for bookings only, or nobody can join from a phone right now: straight to checking in
    if (j.booked && !j.open) { hereAsk(code, v, null); return; }
    if (!j.open) {
      render(header() + '<div class="center"><div class="wait-badge off">' + CLOCK_I + '</div><h1>' + esc(v.name || 'Waitlist') + '</h1>' +
        '<p class="sub">' + (L ? (j.self_join ? 'The line is closed right now.' : 'This place takes names in person.') + ' Please ask at the counter.' : (j.self_join ? 'The waitlist is closed right now.' : 'This place takes names at the host stand.') + ' Please see the host.') + '</p></div>' + waitPlace(v));
      return;
    }
    const picked = { services: [], staff: null };
    const svcHtml = L && L.services.length ? '<div class="field"><label>What would you like?</label><div class="line-svcs" id="wjSvcs">' + L.services.map((s) =>
      '<button type="button" data-id="' + esc(s.id) + '" aria-pressed="false"><b>' + esc(s.name) + '</b><small>' + [s.minutes ? waitMins(s.minutes) : '', s.price_cents ? '$' + (s.price_cents / 100).toFixed(s.price_cents % 100 ? 2 : 0) : ''].filter(Boolean).join(' · ') + '</small></button>').join('') + '</div></div>' : '';
    const staffHtml = L && L.staff.length > 1 ? '<div class="field"><label>Who with?</label><div class="line-svcs is-people" id="wjStaff"><button type="button" class="on" data-id="" aria-pressed="true"><b>Anyone</b><small>' + (L.any ? waitMins(L.any) : 'No wait') + '</small></button>' +
      L.staff.map((s) => '<button type="button" data-id="' + esc(s.id) + '" aria-pressed="false"><b>' + esc(s.name) + '</b><small>' + (s.est ? waitMins(s.est) : 'No wait') + '</small></button>').join('') + '</div></div>' : '';
    const joinText = L ? 'Join the line' : 'Join the waitlist';
    const maxP = Math.max(1, Math.min(50, j.max_party || 8));
    const quote = (n) => (n <= 2 ? j.quotes['2'] : n <= 4 ? j.quotes['4'] : j.quotes['6']);
    let size = Math.min(2, maxP);
    let useEmail = false;
    const sizes = [];
    for (let i = 1; i <= Math.min(maxP, 12); i++) sizes.push(i);
    render(header() +
      '<p class="wait-kicker">' + esc(v.name) + '</p><h1>' + joinText + '</h1>' +
      '<p class="sub" id="wjQuote"></p>' + (j.booked ? '<button type="button" class="here-have" id="wjHave">' + CHECK_I + '<span><b>I have a booking</b><small>Check in here</small></span></button>' : '') + '<div class="gap"></div>' +
      (j.note ? '<div class="card wait-note">' + esc(j.note) + '</div><div class="gap"></div>' : '') +
      '<form class="stack" id="wjForm" novalidate>' +
      '<div class="field"><label for="wjName">Your name</label><input id="wjName" autocomplete="given-name" maxlength="60" required></div>' +
      (L ? svcHtml + staffHtml : '<div class="field"><label>How many people?</label><div class="wait-sizes" id="wjSizes">' +
        sizes.map((n) => '<button type="button" data-n="' + n + '">' + n + '</button>').join('') +
        (maxP > 12 ? '<button type="button" data-more="1">13+</button>' : '') + '</div></div>') +
      '<div class="field" id="wjPhoneF"><label for="wjPhone">Mobile number</label><input id="wjPhone" type="tel" inputmode="tel" autocomplete="tel" placeholder="416 555 0199"><span class="muted">Canada or US numbers.</span>' +
      '<label class="check wait-texts"><input type="checkbox" id="wjTexts"><span><b>Text me when ' + (L ? 'it\'s my turn' : 'my table is ready') + '</b> (optional). I agree to get texts from BarChata about this visit to ' + esc(v.name || 'this business') + ', usually up to 4. Message and data rates may apply. Reply STOP to stop, HELP for help. <a href="/terms#texts" target="_blank" rel="noopener">Terms</a> · <a href="/privacy#texts" target="_blank" rel="noopener">Privacy</a></span></label>' +
      '<span class="muted" id="wjNoTexts">Without texts, keep your spot page open. It tells you when ' + (L ? 'it\'s your turn' : 'your table is ready') + '.</span></div>' +
      '<div class="field" id="wjEmailF" style="display:none"><label for="wjEmail">Email</label><input id="wjEmail" type="email" inputmode="email" autocomplete="email" placeholder="name@email.com"></div>' +
      '<button type="button" class="linkbtn" id="wjSwap">No mobile? Use email instead</button>' +
      '<div class="field"><label for="wjNote">Anything we should know? <span class="muted">(optional)</span></label><input id="wjNote" maxlength="200" placeholder="' + (L ? 'Same as last time, first visit…' : 'High chair, wheelchair, celebrating…') + '"></div>' +
      // They keep a customer list (Dec 28, 2026): offers only with a yes, and the box starts empty.
      (j.keeps ? '<label class="check wait-texts"><input type="checkbox" id="wjOffers"><span><b>Send me offers and news from ' + esc(v.name || 'this business') + '</b> (optional). You can stop anytime.</span></label>' : '') +
      '<p class="err" id="wjErr"></p>' +
      '<button type="submit" class="btn" id="wjGo">' + joinText + '</button>' +
      '</form>' +
      '<p class="legal">' + (j.keeps ? esc(v.name || 'This business') + ' keeps your name, contact and visits so they know you next time. <a href="/privacy" target="_blank" rel="noopener">Privacy</a>' : 'We only use your number or email for updates about this visit.') + '</p>' +
      '<div class="gap"></div>' + waitPlace(v));
    const $q = document.getElementById('wjQuote');
    const paint = () => {
      if (L) {
        const one = L.staff.find((s) => s.id === picked.staff);
        const m = one ? one.est : L.any;
        $q.innerHTML = (j.waiting ? j.waiting + ' waiting · ' : '') + (m > 0 ? 'about <b>' + waitMins(m) + '</b>' + (one ? ' for ' + esc(one.name) : '') : '<b>little or no wait</b> right now');
        return;
      }
      document.querySelectorAll('#wjSizes button').forEach((b) => b.classList.toggle('on', Number(b.dataset.n) === size || (b.dataset.more && size > 12)));
      const m = quote(size);
      $q.innerHTML = (j.waiting ? j.waiting + (j.waiting === 1 ? ' party' : ' parties') + ' waiting · ' : '') + (m > 0 ? 'about <b>' + m + ' min</b> for ' + size : '<b>little or no wait</b> right now');
    };
    if (L) {
      const svcs = document.getElementById('wjSvcs'), staff = document.getElementById('wjStaff');
      if (svcs) svcs.onclick = (e) => {
        const b = e.target.closest('button'); if (!b) return;
        const has = picked.services.includes(b.dataset.id);
        if (!has && picked.services.length >= 6) { toast('Up to 6. Tell them the rest when you arrive.'); return; }
        picked.services = has ? picked.services.filter((x) => x !== b.dataset.id) : picked.services.concat(b.dataset.id);
        b.classList.toggle('on', !has); b.setAttribute('aria-pressed', String(!has));
      };
      if (staff) staff.onclick = (e) => {
        const b = e.target.closest('button'); if (!b) return;
        picked.staff = b.dataset.id || null;
        staff.querySelectorAll('button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
        paint();
      };
    } else document.getElementById('wjSizes').onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.more) { const n = parseInt(prompt('How many people? (up to ' + maxP + ')', '13') || '', 10); if (n >= 1 && n <= maxP) size = n; else if (n > maxP) { toast('For more than ' + maxP + ', please see the host'); } }
      else size = Number(b.dataset.n);
      paint();
    };
    document.getElementById('wjTexts').onchange = (e) => { document.getElementById('wjNoTexts').style.display = e.target.checked ? 'none' : ''; };
    document.getElementById('wjSwap').onclick = () => {
      useEmail = !useEmail;
      document.getElementById('wjPhoneF').style.display = useEmail ? 'none' : '';
      document.getElementById('wjEmailF').style.display = useEmail ? '' : 'none';
      document.getElementById('wjSwap').textContent = useEmail ? 'Use my mobile instead' : 'No mobile? Use email instead';
    };
    paint();
    const have = document.getElementById('wjHave');
    if (have) have.onclick = () => hereAsk(code, v, { text: joinText, go: () => viewWaitJoin(code) });
    else document.getElementById('wjName').focus();
    document.getElementById('wjForm').onsubmit = async (e) => {
      e.preventDefault();
      const $err = document.getElementById('wjErr'); $err.textContent = '';
      const name = document.getElementById('wjName').value.trim();
      const phone = useEmail ? '' : document.getElementById('wjPhone').value.trim();
      const email = useEmail ? document.getElementById('wjEmail').value.trim() : '';
      const note = document.getElementById('wjNote').value.trim();
      if (!name) { $err.textContent = 'Add your name'; return; }
      if (!phone && !email) { $err.textContent = useEmail ? 'Add your email' : 'Add your mobile number'; return; }
      const btn = document.getElementById('wjGo'); btn.disabled = true; btn.textContent = 'Joining…';
      const { data: r, error: e2 } = L ? await sb.rpc('wait_join_line', { p_code: code, p_name: name, p_phone: phone || null, p_email: email || null, p_services: picked.services, p_staff: picked.staff, p_note: note || null, p_texts: useEmail || document.getElementById('wjTexts').checked, ...(j.keeps ? { p_offers: document.getElementById('wjOffers').checked } : {}) })
        : await sb.rpc('wait_join', { p_code: code, p_name: name, p_size: size, p_phone: phone || null, p_email: email || null, p_note: note || null, p_texts: useEmail || document.getElementById('wjTexts').checked });
      if (e2 || !r) { $err.textContent = (e2 && e2.message) || 'Could not join. Please ' + (L ? 'ask at the counter.' : 'see the host.'); btn.disabled = false; btn.textContent = joinText; return; }
      if (r.existing) toast(L ? 'You were already in the line' : 'You were already on the list');
      go('/w/' + r.code);
    };
  }

  // ------------------------------------------------------------------ shared bill (Dec 21, 2026)
  // barchata.com/b/<code>: the "Rate your visit" QR on a BarChata register receipt. Everyone at the table signs in,
  // joins the bill while they're at the place (location and check-in, checked by the server), earns their share of
  // the bill's Hearts and rates the place and what they had. The payer (the member on the bill) rates only.
  const billCodeFromPath = () => { const m = location.pathname.match(/^\/b\/([A-Za-z0-9]{10})\/?$/); return m ? m[1].toUpperCase() : null; };
  const billStar = '<svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true"><path d="' + starPath + '"/></svg>';
  const billStars = (attr, val, label) => '<span class="vz-stars" role="group" aria-label="' + esc(label) + '">' + [1, 2, 3, 4, 5].map((n) =>
    '<button type="button" class="vz-star' + (val && n <= val ? ' on' : '') + '" ' + attr + '="' + n + '" aria-label="' + n + ' star' + (n > 1 ? 's' : '') + '">' + billStar + '</button>').join('') + '</span>';
  // Dec 21, 2026 (Jericho: "this needs the avatars to be synched at all times"): the business's own picture, the same
  // one the app shows (logo, else cover photo, else a live Google photo), and everyone on the bill with their own
  // profile picture. The page re-reads the bill every 10 seconds, so friends appear as they join.
  const billPic = (v) => v.avatar || v.logo_url || v.cover_image || '';
  async function billVenueEnrich(v) {
    if (!v || billPic(v)) return;
    try {
      const { data } = await sb.from('venues').select('logo_url, cover_image').eq('id', v.id).maybeSingle();
      if (data) { v.logo_url = data.logo_url; v.cover_image = data.cover_image; }
    } catch (e) { /* the letter shows */ }
  }
  async function billVenueGoogle(v) {
    if (!v || billPic(v)) return;
    try {
      const { data } = await sb.functions.invoke('venue-photo', { body: { venue_id: v.id, max_width: 240, kind: 'page' } });
      const url = data && data.photo && data.photo.url;
      const el = document.getElementById('billVenuePic');
      if (el && url && /^https:\/\//.test(url)) el.outerHTML = '<div class="img" id="billVenuePic" style="background-image:url(\'' + esc(url) + '\')"></div>';
    } catch (e) { /* the letter stays */ }
  }
  const billVenueImg = (v) => {
    const pic = billPic(v);
    return '<div class="img" id="billVenuePic"' + (pic ? ' style="background-image:url(\'' + esc(pic) + '\')">' : '>' + initial(v.name)) + '</div>';
  };
  const billFace = (p) => {
    const label = p.me ? 'You' : (p.name || 'Guest');
    const pic = p.avatar_url && /^https:\/\//.test(p.avatar_url)
      ? '<span class="bill-face-img" style="background-image:url(\'' + esc(p.avatar_url) + '\')"></span>'
      : '<span class="bill-face-img none">' + initial(p.name || p.username || 'G') + '</span>';
    return '<span class="bill-face' + (p.me ? ' me' : '') + '" title="' + esc(label) + '">' + pic + '<span class="bill-face-n">' + esc(label) + '</span></span>';
  };
  const billPeople = (s) => {
    const people = Array.isArray(s.people) ? s.people : null;
    if (!people) return '';
    const open = Math.max(0, Number(s.seats_left) || 0);
    const empty = Array.from({ length: Math.min(open, 6) }, () => '<span class="bill-face"><span class="bill-face-img open">+</span><span class="bill-face-n">Open</span></span>').join('');
    return '<div class="card" id="billPeople"><b>At this table</b><p class="muted" style="margin:2px 0 10px">' +
      people.length + ' joined · ' + s.seats + ' guest' + (s.seats === 1 ? '' : 's') + ' on the bill</p>' +
      '<div class="bill-faces">' + people.map(billFace).join('') + empty + '</div></div><div class="gap"></div>';
  };
  // Phones: open this bill in the BarChata app (it has the same screen, and the app already has location).
  const billIsPhone = () => /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || '');
  const billOpenApp = (code) => billIsPhone()
    ? '<a class="btn secondary bill-app" href="barchata://b/' + esc(code) + '">' + LOGO_IMG() + 'Open in the BarChata app</a><div class="gap"></div>'
    : '';
  function LOGO_IMG() { return '<img src="' + LOGO + '" alt="" width="22" height="22" style="border-radius:6px">'; }
  let billTimer = null;
  function billWatch(code) {
    clearInterval(billTimer);
    billTimer = setInterval(async () => {
      if (billCodeFromPath() !== code || document.hidden) { if (billCodeFromPath() !== code) clearInterval(billTimer); return; }
      try {
        const { data } = await sb.rpc('bill_share_preview', { p_code: code });
        if (!data || !data.ok) return;
        const box = document.getElementById('billPeople');
        if (box && Array.isArray(data.people)) box.outerHTML = billPeople(data).replace(/<div class="gap"><\/div>$/, '');
        const pic = document.getElementById('billVenuePic');
        const fresh = billPic(data.venue || {});
        if (pic && fresh && !pic.style.backgroundImage.includes(fresh)) pic.outerHTML = billVenueImg(data.venue);
      } catch (e) { /* try again next time */ }
    }, 10000);
  }
  const billHead = (s) => {
    const v = s.venue || {};
    const where = ['Order #' + s.order_number, s.table ? 'Table ' + s.table : '', v.city || ''].filter(Boolean).join(' · ');
    return header() + '<p class="gift-kicker">Rate your visit</p><div class="card"><div class="venue">' + billVenueImg(v) +
      '<div><div class="name">' + esc(v.name) + '</div><div class="muted">' + esc(where) + '</div></div></div></div><div class="gap"></div>' +
      billPeople(s);
  };

  async function viewBill(code) {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) {
      try { localStorage.setItem(RETURN, JSON.stringify({ path: '/b/' + code, at: Date.now() })); } catch (e) {}
      render(header() + '<div class="center"><div class="gift-badge">' + billStar + '</div><h1>Rate your visit</h1>' +
        '<p class="sub">Everyone at the table can rate the place and earn their share of the Hearts on this bill. Sign in to BarChata to join it. It takes a few seconds.</p>' +
        '<div class="stack" style="width:100%">' + (billIsPhone() ? '<a class="btn" href="barchata://b/' + esc(code) + '">Open in the BarChata app</a>' : '') +
        '<a class="btn' + (billIsPhone() ? ' secondary' : '') + '" href="/app?mode=signup" data-link>Create a free account</a><a class="btn secondary" href="/app?mode=signin" data-link>I have an account</a></div></div>' +
        appBanner());
      return;
    }
    loading();
    const { data: s, error } = await sb.rpc('bill_share_preview', { p_code: code });
    if (error || !s || !s.ok) {
      render(header() + '<div class="center"><div class="gift-badge off">' + billStar + '</div><h1>Bill not found</h1><p class="sub">' +
        esc((s && s.message) || 'Check the code under the QR on your receipt. It looks like T226RAXF5C.') + '</p>' +
        '<div class="stack" style="width:100%"><a class="btn secondary" href="/app" data-link>Go to BarChata</a></div></div>');
      return;
    }
    await billVenueEnrich(s.venue);
    if (s.joined) return viewBillRate(code, s, '');
    const v = s.venue || {};
    const closed = s.join_until && new Date(s.join_until).getTime() < Date.now();
    const items = (s.items || []).map((i) => '<li>' + (i.quantity > 1 ? i.quantity + ' × ' : '') + esc(i.name) + '</li>').join('');
    let offer;
    if (s.is_staff) offer = '<b>You run ' + esc(v.name) + '</b><p class="muted">Owners and staff can\'t join a guest\'s bill or earn Hearts on it. Your guests scan the QR on their receipt to join, and you\'ll see them here as they do.</p>';
    else if (closed) offer = '<b>This bill is closed for joining.</b><p class="muted">Friends can join for 3 hours after the bill is paid, while they are at ' + esc(v.name) + '.</p>';
    else if (s.is_payer) offer = '<b>You paid this bill</b><p class="muted">You already earned ' + nHearts(s.payer_hearts) + ' Hearts. Join to rate your visit.</p>';
    else if (s.seats_left <= 0) offer = '<b>Everyone on this bill already joined.</b><p class="muted">The bill is for ' + s.seats + ' guest' + (s.seats === 1 ? '' : 's') + '. Ask your server to add guests to the bill next time.</p>';
    else offer = '<b>Earn ' + nHearts(s.hearts_each) + ' Hearts for your share</b><p class="muted">' + s.seats_left + ' of ' + s.seats +
      ' spot' + (s.seats === 1 ? '' : 's') + ' left on this bill. You need to be at ' + esc(v.name) + ' with location on; we check you in if you aren\'t yet.</p>';
    const canJoin = !s.is_staff && !closed && (s.is_payer || s.seats_left > 0);
    render(billHead(s) + billOpenApp(code) +
      '<div class="card bill-offer">' + offer + '</div><div class="gap"></div>' +
      (items ? '<div class="card"><b>On this bill</b><ul class="bill-list">' + items + '</ul></div><div class="gap"></div>' : '') +
      (canJoin ? '<button class="btn" type="button" id="billJoin">Join the bill</button><p class="bill-err" id="billErr" role="alert"></p>' : '') +
      '<p class="legal">Your location is only used to check you are at ' + esc(v.name) + ' and is not saved.</p>' + appBanner());
    billVenueGoogle(v);
    billWatch(code);
    const b = document.getElementById('billJoin');
    if (!b) return;
    b.onclick = async () => {
      const err = document.getElementById('billErr');
      err.textContent = '';
      b.disabled = true; b.textContent = 'Checking you are at ' + (v.name || 'the place') + '…';
      const fix = await locate();
      if (!fix || fix.lat == null) {
        b.disabled = false; b.textContent = 'Join the bill';
        const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent || '');
        err.textContent = fix && fix.error === 'denied'
          ? (ios
            ? 'Safari can\'t use your location. Tap "Open in the BarChata app" above, or turn on Settings > Privacy & Security > Location Services > Safari Websites, then try again.'
            : 'Location is off for this site. Tap "Open in the BarChata app" above, or allow location for barchata.com in your browser settings, then try again.')
          : 'We couldn\'t find your location. Step near a window or turn on Wi-Fi, then try again.';
        return;
      }
      let r = null;
      try { const res = await sb.rpc('bill_share_join', { p_code: code, p_lat: fix.lat, p_lng: fix.lng }); r = res.error ? { ok: false, message: res.error.message } : res.data; }
      catch (e) { r = { ok: false, message: 'No internet connection. Try again.' }; }
      if (!r || !r.ok) {
        b.disabled = false; b.textContent = 'Join the bill';
        err.textContent = (r && r.message) || 'Could not join the bill. Try again.';
        return;
      }
      if (r.venue && !billPic(r.venue)) { r.venue.logo_url = v.logo_url; r.venue.cover_image = v.cover_image; }
      viewBillRate(code, r, r.message || '');
    };
  }

  // After joining: rate the place (a verified rating) and each thing on the bill. Every tap saves.
  async function viewBillRate(code, s, msg) {
    const v = s.venue || {};
    const { data: { session } } = await sb.auth.getSession();
    const uid = session && session.user && session.user.id;
    let mine = null; let itemRates = {};
    try {
      const [{ data: rv }, { data: ir }] = await Promise.all([
        sb.from('venue_reviews').select('rating, content').eq('venue_id', v.id).eq('user_id', uid).maybeSingle(),
        sb.from('item_reviews').select('item_index, rating').eq('bill_share_id', s.share_id),
      ]);
      mine = rv || null;
      (ir || []).forEach((x) => { itemRates[x.item_index] = x.rating; });
    } catch (e) { /* show empty stars */ }
    const earned = Number(s.hearts != null ? s.hearts : s.my_hearts) || 0;
    const banner = msg || (earned > 0 ? 'You earned ' + nHearts(earned) + ' Hearts for your share of the bill.' : 'You joined this bill.');
    const items = (s.items || []).map((i) => '<div class="bill-item"><span>' + (i.quantity > 1 ? i.quantity + ' × ' : '') + esc(i.name) + '</span>' +
      billStars('data-ir' + i.index, itemRates[i.index], 'Rate ' + i.name) + '</div>').join('');
    render(billHead(s) +
      '<div class="bill-ok">' + esc(banner) + '</div><div class="gap"></div>' +
      '<div class="card"><b>How was ' + esc(v.name) + '?</b><div class="bill-place">' + billStars('data-vr', mine && mine.rating, 'Rate ' + v.name) + '</div>' +
      '<textarea class="bill-note" id="billNote" maxlength="1000" rows="3" placeholder="Tell others what you liked (optional)">' + esc((mine && mine.content) || '') + '</textarea>' +
      '<button class="btn secondary sm" type="button" id="billSaveNote">Save review</button>' +
      '<p class="muted bill-verified">Your review shows as a verified visit.</p></div><div class="gap"></div>' +
      (items ? '<div class="card"><b>Rate what you had</b><div class="bill-items">' + items + '</div></div>' : '') +
      appBanner());
    await billVenueEnrich(v);
    billVenueGoogle(v);
    billWatch(code);
    const paint = (attr, n) => document.querySelectorAll('[' + attr + ']').forEach((x) => x.classList.toggle('on', Number(x.getAttribute(attr)) <= n));
    const saveReview = async (rating, content) => {
      const row = { user_id: uid, venue_id: v.id, rating };
      if (content != null) row.content = content;
      const { error } = await sb.from('venue_reviews').upsert(row, { onConflict: 'user_id,venue_id' });
      if (error) throw error;
    };
    let placeRating = (mine && mine.rating) || 0;
    document.querySelectorAll('[data-vr]').forEach((x) => { x.onclick = async () => {
      const n = Number(x.getAttribute('data-vr')); const prev = placeRating;
      placeRating = n; paint('data-vr', n);
      try { await saveReview(n, null); toast('Thanks! Your rating is saved.'); }
      catch (e) { placeRating = prev; paint('data-vr', prev); toast(/own business/i.test(e.message || '') ? 'You can’t rate your own business.' : 'Could not save your rating. Try again.'); }
    }; });
    document.getElementById('billSaveNote').onclick = async () => {
      if (!placeRating) { toast('Tap the stars for ' + (v.name || 'the place') + ' first.'); return; }
      try { await saveReview(placeRating, document.getElementById('billNote').value.trim().slice(0, 1000)); toast('Thanks! Your review is saved.'); }
      catch (e) { toast('Could not save your review. Try again.'); }
    };
    (s.items || []).forEach((i) => {
      const attr = 'data-ir' + i.index;
      document.querySelectorAll('[' + attr + ']').forEach((x) => { x.onclick = async () => {
        const n = Number(x.getAttribute(attr)); const prev = itemRates[i.index] || 0;
        itemRates[i.index] = n; paint(attr, n);
        const { data, error } = await sb.rpc('review_bill_item', { p_share: s.share_id, p_item_index: i.index, p_rating: n, p_comment: null });
        if (error || !data || !data.ok) { itemRates[i.index] = prev; paint(attr, prev); toast((data && data.message) || 'Could not save that rating. Try again.'); }
        else toast('Saved: ' + i.name);
      }; });
    });
  }

  async function route() {
    stopWaitTimer();
    const params = new URLSearchParams(location.search);
    if (params.get('unsub')) return viewUnsub(params.get('unsub'));
    if (params.get('stop')) return viewStop(params.get('stop'));
    if (/^\/s\/?$/i.test(location.pathname)) return viewCoaster(params); // printed coaster QR
    const spot = waitSpotFromPath();
    if (spot) return viewWaitSpot(spot); // a guest's spot on a waitlist: no account needed
    const here = hereFromPath();
    if (here) return viewHere(here); // "I'm here" from a booking email: no account needed
    const wjoin = waitJoinFromPath();
    if (wjoin) return viewWaitJoin(wjoin); // join a waitlist from the QR at the door
    const gift = giftCodeFromPath();
    if (gift) return viewGift(gift); // a friend's gift: no account needed
    const bill = billCodeFromPath();
    if (bill) return viewBill(bill); // a shared bill: friends at the table rate and earn their share
    if (/^\/app\/reset\/?$/i.test(location.pathname) || params.get('token_hash') || params.get('reset')) return resetFromLink(params);
    if (/^\/app\/oauth\/?$/i.test(location.pathname)) {
      const { data: { session: s0 } } = await sb.auth.getSession();
      history.replaceState({}, '', '/app');
      if (!s0) return viewAuth('signin', "That sign-in didn't finish. Please try again, or use your email and password.");
      if (await needsFinish(s0)) return viewFinish(s0);
      return afterAuth();
    }
    const code = scanCodeFromPath();
    if (code && STAFF_CODE.test(code)) return viewStaffCode(code);
    const { data: { session } } = await sb.auth.getSession();
    if (session && (await needsFinish(session))) { if (code) rememberScan(code); return viewFinish(session); }
    if (code) return viewScan(code);
    if (session) { const back = takeReturn(); if (back) { location.href = back; return; } }
    if (/^\/gift(\/ask)?\/?$/i.test(location.pathname) && !(await giftsOn())) return viewGiftsPaused();
    if (/^\/gift\/?$/i.test(location.pathname)) {
      if (session) return viewSendGift(session);
      try { localStorage.setItem(RETURN, JSON.stringify({ path: '/gift', at: Date.now() })); } catch (e) {}
      return viewAuth('signin');
    }
    if (/^\/gift\/ask\/?$/i.test(location.pathname)) {
      if (session) return viewAskPlace();
      try { localStorage.setItem(RETURN, JSON.stringify({ path: '/gift/ask', at: Date.now() })); } catch (e) {}
      return viewAuth('signin');
    }
    if (location.pathname.startsWith('/join')) return session ? viewHome(session) : viewAuth('signup');
    if (!session) return viewAuth(params.get('mode') === 'signin' ? 'signin' : 'signup');
    const pending = takeScan();
    if (pending) return viewScan(pending);
    return viewHome(session);
  }

  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-link]');
    if (a) { e.preventDefault(); go(a.getAttribute('href')); return; }
    const g = e.target.closest('[data-go]');
    if (g) { e.preventDefault(); go(g.dataset.go); }
  });
  window.addEventListener('popstate', route);
  sb.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') viewReset();
    // Web Insights: link this browser's earlier anonymous visits to the account.
    try {
      const m = session && session.user && document.cookie.match(/(?:^|; )bc_vid=([0-9a-f-]{36})/i);
      if (!m) return;
      const key = 'bc_vid_linked:' + session.user.id + ':' + m[1];
      if (localStorage.getItem(key)) return;
      sb.rpc('analytics_link_visitor', { p_visitor: m[1] }).then(({ error }) => { if (!error) { try { localStorage.setItem(key, '1'); } catch (e) {} } });
    } catch (e) { /* analytics must never break the app */ }
  });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/app/sw.js', { scope: '/app/' }).catch(() => {});
  route();
})();
