// Light / dark for the small pages (Dec 24, 2026). Loaded in <head>, before the page paints.
// Starts light; dark only when the visitor picked it on any BarChata site (bc_look cookie).
(function () {
  var r = document.documentElement, m = null;
  try { var c = document.cookie.match(/(?:^|; )bc_look=(dark|light)/); m = c ? c[1] : localStorage.getItem('bc-look'); } catch (e) {}
  r.setAttribute('data-theme', m === 'dark' ? 'dark' : 'light');
  var SUN = '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>', MOON = '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>';
  function paint(b) {
    var d = r.getAttribute('data-theme') === 'dark', t = d ? 'Switch to light mode' : 'Switch to dark mode';
    b.innerHTML = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (d ? SUN : MOON) + '</svg>';
    b.setAttribute('aria-label', t); b.title = t;
  }
  document.addEventListener('DOMContentLoaded', function () {
    var b = document.querySelector('[data-look-switch]'); if (!b) return;
    paint(b);
    b.addEventListener('click', function () {
      var n = r.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      r.setAttribute('data-theme', n); paint(b);
      try {
        var d = /(^|\.)barchata\.com$/.test(location.hostname) ? '; domain=.barchata.com' : '';
        document.cookie = 'bc_look=' + n + '; path=/; max-age=31536000; samesite=lax' + d + (location.protocol === 'https:' ? '; secure' : '');
        localStorage.setItem('bc-look', n);
      } catch (e) {}
    });
  });
})();
