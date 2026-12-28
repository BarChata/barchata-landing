#!/usr/bin/env python3
"""Builds barchata.com product and comparison pages from one template (Dec 27, 2026).

Jericho's SEO audit asked for product pages (/pos /phone /bartv /loyalty /online-ordering /gift-cards) and comparison
pages (/vs/toast /vs/square /vs/owner /vs/lightspeed). Content lives below; run `python3 scripts/build-pages.py` after
editing and commit the generated HTML. Pricing comes from the plan table (Starter $150, Pro $300, Elite $500,
Enterprise from $1,000; Line add-on $29 / $79 / $149). Competitor lines are deliberately general — no prices quoted for
them, since those change; each /vs page says so and links to the competitor's own site.
"""
import json, os, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
GRADE = "https://biz.barchata.com/grade"
SIGNUP = "https://biz.barchata.com/signup"

CSS = """
:root{--orange:#F27D26;--orange-hover:#E06E14;--orange-soft:rgba(242,125,38,0.08);--orange-border:rgba(242,125,38,0.22);--bg:#FBFAF7;--bg-alt:#F3F1EB;--surface:#FFFFFF;--text:#16150F;--text-2:#5E5C55;--text-3:#9A988F;--border:#E8E6DF;--good:#16A34A;--good-soft:rgba(22,163,74,0.10)}
[data-theme="dark"]{--orange:#F27D26;--orange-hover:#FF8C3A;--orange-soft:rgba(242,125,38,0.12);--orange-border:rgba(242,125,38,0.3);--bg:#0A0A0D;--bg-alt:#101014;--surface:#151519;--text:#F0EFE9;--text-2:#A3A19A;--text-3:#6A6963;--border:#222228;--good:#22C55E;--good-soft:rgba(34,197,94,0.12)}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:'DM Sans',sans-serif;color:var(--text);background:var(--bg);line-height:1.6;font-size:16px}
a{color:inherit;text-decoration:none}
h1,h2,h3{letter-spacing:-0.025em;line-height:1.1}
.wrap{max-width:1120px;margin:0 auto;padding:0 24px}
.nav{position:sticky;top:0;z-index:20;background:color-mix(in srgb,var(--bg) 86%,transparent);backdrop-filter:blur(12px);border-bottom:1px solid var(--border)}
.nav-inner{max-width:1120px;margin:0 auto;padding:14px 24px;display:flex;align-items:center;justify-content:space-between;gap:16px}
.brand{display:flex;align-items:center;gap:10px;font-weight:700;font-size:20px;letter-spacing:-0.02em}
.brand img{width:30px;height:30px}
.nav-links{display:flex;gap:22px;font-size:14.5px;color:var(--text-2)}
.nav-links a:hover{color:var(--text)}
.nav-right{display:flex;align-items:center;gap:10px}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;font-weight:600;font-size:15px;border-radius:12px;padding:13px 20px;border:1px solid transparent;cursor:pointer;font-family:inherit;transition:all .15s}
.btn-primary{background:var(--orange);color:#fff}.btn-primary:hover{background:var(--orange-hover)}
.btn-ghost{background:var(--surface);border-color:var(--border);color:var(--text)}.btn-ghost:hover{border-color:var(--text-3)}
.theme-btn{width:38px;height:38px;border-radius:10px;border:1px solid var(--border);background:var(--surface);display:grid;place-items:center;cursor:pointer;color:var(--text)}
.theme-btn svg{width:18px;height:18px}
.hero{padding:72px 0 56px}
.hero-grid{display:grid;grid-template-columns:minmax(0,1.02fr) minmax(0,.98fr);gap:56px;align-items:center}
.hero-vis{position:relative;border-radius:24px;overflow:hidden;aspect-ratio:4/3;background:#0C0C0C;box-shadow:0 30px 80px rgba(0,0,0,.28),0 0 0 1px rgba(255,255,255,.06)}
.hero-vis img{display:block;width:100%;height:100%;object-fit:cover}
.hero-vis:after{content:"";position:absolute;inset:0;border-radius:24px;box-shadow:inset 0 0 0 1px rgba(255,255,255,.08);pointer-events:none}
[data-theme="dark"] .hero-vis{box-shadow:0 30px 80px rgba(0,0,0,.6),0 0 60px rgba(242,125,38,.08)}
@media(max-width:960px){.hero-grid{grid-template-columns:1fr;gap:36px}.hero-vis{max-width:640px}}
.eyebrow{display:inline-block;font-size:12.5px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--orange);margin-bottom:16px}
.hero h1{font-size:clamp(36px,4.6vw,56px);font-weight:700;max-width:860px}
.hero h1 em{font-style:normal;color:var(--orange)}
.lead{font-size:19px;color:var(--text-2);max-width:680px;margin:22px 0 30px}
.btns{display:flex;gap:12px;flex-wrap:wrap}
.note{font-size:14px;color:var(--text-3);margin-top:12px}
section{padding:56px 0}
.alt{background:var(--bg-alt)}
h2{font-size:clamp(28px,4vw,40px);font-weight:700;margin-bottom:12px}
.sub{color:var(--text-2);font-size:17px;max-width:680px;margin-bottom:36px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px}
.card{background:var(--surface);border:1px solid var(--border);border-radius:18px;padding:24px}
.card h3{font-size:19px;margin-bottom:8px}
.card p{color:var(--text-2);font-size:15px}
.num{font-size:34px;font-weight:700;color:var(--orange);line-height:1;margin-bottom:10px}
.steps{counter-reset:s;display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px}
.cities{display:flex;flex-wrap:wrap;gap:10px}
.city{display:inline-flex;align-items:baseline;gap:8px;background:var(--surface);border:1px solid var(--border);border-radius:999px;padding:10px 16px;font-size:14.5px;transition:border-color .15s,transform .15s}
.city b{font-weight:700}.city span{color:var(--text-3);font-size:13px}
.city:hover{border-color:var(--orange);transform:translateY(-1px)}
/* No orphan cards: a row count that divides the card count at every width. */
.grid[data-n="2"]{grid-template-columns:repeat(2,minmax(0,1fr))}
.grid[data-n="3"],.steps[data-n="3"]{grid-template-columns:repeat(3,minmax(0,1fr))}
.grid[data-n="4"],.steps[data-n="4"]{grid-template-columns:repeat(4,minmax(0,1fr))}
.grid[data-n="6"]{grid-template-columns:repeat(3,minmax(0,1fr))}
@media(max-width:1000px){.grid[data-n="4"],.steps[data-n="4"]{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:700px){.grid[data-n="2"],.grid[data-n="3"],.grid[data-n="4"],.grid[data-n="6"],.steps[data-n="3"],.steps[data-n="4"]{grid-template-columns:1fr}}
.step{background:var(--surface);border:1px solid var(--border);border-radius:18px;padding:24px;position:relative}
.step::before{counter-increment:s;content:counter(s);display:grid;place-items:center;width:34px;height:34px;border-radius:50%;background:var(--orange-soft);color:var(--orange);font-weight:700;margin-bottom:12px}
table{width:100%;border-collapse:collapse;background:var(--surface);border:1px solid var(--border);border-radius:18px;overflow:hidden;font-size:15px}
th,td{padding:14px 16px;text-align:left;border-bottom:1px solid var(--border);vertical-align:top}
th{font-size:13px;letter-spacing:.06em;text-transform:uppercase;color:var(--text-3);background:var(--bg-alt)}
tr:last-child td{border-bottom:0}
td.y{color:var(--good);font-weight:700}td.n{color:var(--text-3)}
.tbl{overflow:auto;border-radius:18px}
.faq details{background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:16px 20px;margin-bottom:10px}
.faq summary{font-weight:600;cursor:pointer;font-size:16px}
.faq p{color:var(--text-2);margin-top:8px;font-size:15px}
.free{display:grid;grid-template-columns:auto 1fr auto;gap:10px 28px;align-items:center;background:var(--surface);border:1px solid var(--border);border-radius:18px;padding:20px 24px;margin-bottom:14px}
.free .fl{display:flex;align-items:baseline;gap:10px;white-space:nowrap}.free .fl small{color:var(--text-3);font-size:13px;letter-spacing:.06em;text-transform:uppercase;font-weight:700}.free .fl b{font-size:26px}
.free p{color:var(--text-2);font-size:15px;margin:0}
.free .btn{padding:10px 16px;font-size:14px;white-space:nowrap}
.price{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}
.price .card{display:flex;flex-direction:column;position:relative}
.price .card b{font-size:26px;display:block;margin:6px 0 4px;white-space:nowrap;letter-spacing:-.02em}
.price .card b small{font-size:15px;color:var(--text-3);font-weight:600}
.price .card p{flex:1;margin-bottom:16px}
.price .card .btn{padding:10px 14px;font-size:14px;width:100%}
.price .card.hot{border-color:var(--orange)}
.price .card.hot .pop{position:absolute;top:-11px;left:20px;background:var(--orange);color:#fff;font-size:11px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;border-radius:999px;padding:4px 10px}
.price small{color:var(--text-3)}
@media(max-width:900px){.price{grid-template-columns:repeat(2,minmax(0,1fr))}.free{grid-template-columns:1fr auto}.free p{grid-column:1 / -1}}
@media(max-width:560px){.price{grid-template-columns:1fr}.free{grid-template-columns:1fr}.free .btn{width:100%}}
.cta{background:var(--text);color:var(--bg);border-radius:24px;padding:48px 32px;text-align:center}
[data-theme="dark"] .cta{background:var(--surface);color:var(--text);border:1px solid var(--border)}
.cta h2{margin-bottom:10px}.cta p{opacity:.8;margin-bottom:24px}
footer{border-top:1px solid var(--border);padding:40px 0;font-size:14px;color:var(--text-3)}
.f-links{display:flex;flex-wrap:wrap;gap:8px 20px;margin-bottom:14px}
.f-links a:hover{color:var(--text)}
.disc{font-size:13px;color:var(--text-3);margin-top:16px}
.btn{white-space:nowrap}
@media(max-width:760px){.nav-links{display:none}.hero{padding:48px 0 36px}.nav-inner{padding:12px 16px}.nav-right .btn-ghost{display:none}.nav-right .btn-primary{padding:10px 14px!important;font-size:14px}}
"""

LOGO = "/assets/barchata-icon.png"

VISUALS = {
    "pos": "BarChata Register on a tablet at a bar counter, showing the guest 30 Hearts earned on the bill",
    "phone": "BarChata Line dashboard — your business number, who rings, and Mia the AI assistant — with an incoming call",
    "bartv": "BarTV on a bar television running live trivia with a scan-to-play code",
    "loyalty": "The BarChata customer screen showing Hearts earned on this visit and one-tap sign-up",
    "ordering": "BarGrub online ordering on a phone next to a printed pickup ticket",
    "gift": "Two BarChata digital gift cards for a bar and a café",
}
PRODUCT_VISUAL = {"/pos": "pos", "/phone": "phone", "/bartv": "bartv", "/loyalty": "loyalty", "/online-ordering": "ordering", "/gift-cards": "gift"}

FOOTER_LINKS = [("/pos", "BarChata POS"), ("/phone", "BarChata Line"), ("/bartv", "BarTV"), ("/loyalty", "Hearts Loyalty"), ("/online-ordering", "BarGrub Ordering"), ("/gift-cards", "Gift Cards"),
                ("/vs/toast", "Compare vs Toast"), ("/vs/square", "Compare vs Square"), ("/vs/owner", "Compare vs Owner"), ("/vs/lightspeed", "Compare vs Lightspeed"),
                ("/canada", "Canada"), ("/usa", "United States"), ("/mexico", "Mexico"),
                ("/about", "About BarChata"), ("/founders", "Founders Offer"), (GRADE, "Business Scan"), ("/support", "Support"), ("mailto:hello@barchata.com", "Contact Us"), ("https://partners.barchata.com", "Become a Partner"),
                ("/privacy", "Privacy"), ("/terms", "Terms"), ("/child-safety", "Child Safety"), ("/delete-account", "Delete Account")]

FREE_PLAN = ("Freemium", "$0", "Free listing, Hearts on the bill and the Register app. Optional one-time $100 for 5,000 Hearts to launch your program on day one.")
PLANS = [("Starter", "$150<small>/mo</small>", "2,500 Hearts a month, campaigns, bookings, gift cards. $150 setup.", False),
         ("Pro", "$300<small>/mo</small>", "5,000 Hearts, BarChata Line included, AI Command Center. $200 setup.", True),
         ("Elite", "$500<small>/mo</small>", "7,500 Hearts, Line Pro, BarTV screens included. $250 setup.", False),
         ("Enterprise", "From $1,000<small>/mo</small>", "Every add-on, multi-location, custom terms.", False)]


def theme_js():
    return """<script>
(function(){var s=null;try{s=localStorage.getItem('bc-look')}catch(e){}var m=(s==='dark'||s==='light')?s:'light';document.documentElement.setAttribute('data-theme',m);})();
function toggleTheme(){var h=document.documentElement,n=h.getAttribute('data-theme')==='light'?'dark':'light';h.setAttribute('data-theme',n);try{localStorage.setItem('bc-look',n)}catch(e){}updI(n)}
function updI(t){var i=document.getElementById('t-icon');if(!i)return;i.innerHTML=t==='dark'?'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>':'<path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/>'}
document.addEventListener('DOMContentLoaded',function(){updI(document.documentElement.getAttribute('data-theme'))});
</script>"""


ORG = {"@type": "Organization", "@id": "https://www.barchata.com/#org", "name": "BarChata", "legalName": "BarChata Corp.",
       "alternateName": ["BarChata Corp", "BarChata Biz", "BarChata Social"], "url": "https://www.barchata.com/",
       "logo": {"@type": "ImageObject", "url": "https://www.barchata.com/icon-512.png", "width": 512, "height": 512},
       "description": "BarChata is a Canadian software company headquartered in Toronto, serving Canada, the United States, Mexico and Latin America. BarChata Biz gives bars, restaurants, cafés, salons, gyms and shops a point of sale, a loyalty program (Hearts), a business phone with an AI assistant, BarTV screens, online ordering and gift cards in one dashboard; BarChata Social is the free consumer app where people discover places, check in and earn Hearts.",
       "foundingDate": "2025", "foundingLocation": {"@type": "Place", "name": "Toronto, Ontario, Canada"},
       "address": {"@type": "PostalAddress", "addressLocality": "Toronto", "addressRegion": "ON", "addressCountry": "CA"},
       "areaServed": ["CA", "US", "MX", "BR"], "knowsAbout": ["point of sale", "restaurant POS", "bar POS", "customer loyalty programs", "business phone systems", "AI phone answering", "digital signage for bars", "online ordering", "gift cards"],
       "telephone": "+1-437-525-4646", "email": "hello@barchata.com", "openingHours": "Mo-Fr 09:00-18:00",
       "contactPoint": {"@type": "ContactPoint", "contactType": "sales", "telephone": "+1-437-525-4646", "email": "hello@barchata.com", "areaServed": ["CA", "US", "MX"], "availableLanguage": ["en", "fr", "pt", "es"]},
       "sameAs": ["https://www.instagram.com/barchataapp", "https://www.tiktok.com/@barchataapp", "https://www.youtube.com/@barchataapp",
                  "https://apps.apple.com/app/barchata-social/id6769344926", "https://play.google.com/store/apps/details?id=com.barchata.social",
                  "https://docs.barchata.com/", "https://partners.barchata.com/", "https://marketplace.barchata.com/", "https://biz.barchata.com/"]}
WEBSITE = {"@type": "WebSite", "@id": "https://www.barchata.com/#site", "url": "https://www.barchata.com/", "name": "BarChata", "publisher": {"@id": "https://www.barchata.com/#org"}}

def crumbs(slug, title):
    parts = [("Home", "https://www.barchata.com/")]
    if slug.startswith("/vs/"): parts.append(("Compare", "https://www.barchata.com/vs/toast"))
    parts.append((title.split(" — ")[0].split(" | ")[0], f"https://www.barchata.com{slug}"))
    return {"@type": "BreadcrumbList", "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": n, "item": u} for i, (n, u) in enumerate(parts)]}


def page(slug, title, desc, h1, lead, eyebrow, body, faq, ld_extra=None, cta_label="Claim your business — free", visual=None):
    url = f"https://www.barchata.com{slug}"
    og = f"https://www.barchata.com/assets/products/{visual}-og.jpg" if visual else "https://www.barchata.com/assets/og-home.png"
    faq_ld = {"@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in faq]}
    graph = [ORG, WEBSITE, {"@type": "WebPage", "url": url, "name": title, "description": desc, "isPartOf": {"@id": "https://www.barchata.com/#site"}, "publisher": {"@id": "https://www.barchata.com/#org"}, "inLanguage": "en-CA"}, crumbs(slug, title)]
    if faq: graph.append(faq_ld)
    if ld_extra: graph.append(ld_extra)
    faq_html = "".join(f"<details><summary>{q}</summary><p>{a}</p></details>" for q, a in faq)
    vis_html = ""
    if visual:
        v = VISUALS[visual]
        vis_html = f'<div class="hero-vis"><img src="/assets/products/{visual}.webp" srcset="/assets/products/{visual}-800.webp 800w, /assets/products/{visual}.webp 1800w" sizes="(max-width:960px) 92vw, 46vw" width="1800" height="1350" alt="{v}" fetchpriority="high"></div>'
    footer = "".join(f'<a href="{h}">{t}</a>' for h, t in FOOTER_LINKS)
    return f"""<!DOCTYPE html>
<html lang="en" data-theme="light">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>{title}</title>
<meta name="description" content="{desc}">
<link rel="canonical" href="{url}">
<meta property="og:type" content="website"><meta property="og:url" content="{url}"><meta property="og:title" content="{title}"><meta property="og:description" content="{desc}">
<meta property="og:image" content="{og}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="{og}">
<meta name="theme-color" content="#F27D26">
<link rel="icon" href="/favicon.ico"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,600;9..40,700&display=swap" rel="stylesheet">
<script type="application/ld+json">{json.dumps({"@context": "https://schema.org", "@graph": graph}, ensure_ascii=False)}</script>
{theme_js()}
<style>{CSS}{SHELL_CSS}</style>
</head>
<body>
<nav class="nav"><div class="nav-inner">
  <a href="/" class="brand"><img src="{LOGO}" alt="">BarChata</a>
  <div class="nav-links"><a href="/pos">POS</a><a href="/phone">Phone</a><a href="/loyalty">Loyalty</a><a href="/bartv">BarTV</a><a href="/online-ordering">Ordering</a><a href="/#pricing">Pricing</a><a href="/about">About</a></div>
  <div class="nav-right"><a class="btn btn-ghost" href="https://biz.barchata.com/login" style="padding:10px 14px">Sign in</a><button class="theme-btn" onclick="toggleTheme()" aria-label="Switch light or dark mode"><svg id="t-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"></svg></button><a class="btn btn-primary" href="{SIGNUP}" style="padding:10px 16px">Start free</a></div>
</div></nav>
<header class="hero"><div class="wrap{' hero-grid' if visual else ''}"><div>
  <span class="eyebrow">{eyebrow}</span>
  <h1>{h1}</h1>
  <p class="lead">{lead}</p>
  <div class="btns"><a class="btn btn-primary" href="{SIGNUP}">{cta_label}</a><a class="btn btn-ghost" href="{GRADE}">Grade my business — free report</a></div>
  <p class="note">No contract. No credit card to start. Built in Canada — serving Canada, US, Mexico and Latin America — for every business that runs on repeat customers.</p>
</div>{vis_html}</div></header>
{body}
<section><div class="wrap"><h2>Plans</h2><p class="sub" style="margin-bottom:24px">Priced per location. Annual billing takes 15% off. Setup fees can be waived by your BarChata rep.</p>
<div class="free"><div class="fl"><small>{FREE_PLAN[0]}</small><b>{FREE_PLAN[1]}</b></div><p>{FREE_PLAN[2]}</p><a class="btn btn-primary" href="{SIGNUP}">Start free</a></div>
<div class="price">{''.join(f'<div class="card{" hot" if hot else ""}">{"<span class=pop>Most popular</span>" if hot else ""}<small>{n}</small><b>{p}</b><p>{d}</p><a class="btn {"btn-primary" if hot else "btn-ghost"}" href="{"mailto:hello@barchata.com?subject=Enterprise%20pricing" if n == "Enterprise" else SIGNUP}">{"Talk to us" if n == "Enterprise" else "Start free"}</a></div>' for n, p, d, hot in PLANS)}</div>
<p class="disc">Founding Venues: the first 100 businesses get every add-on for $250/mo. <a href="/founders" style="color:var(--orange)">See the Founders offer →</a></p></div></section>
<section class="alt"><div class="wrap"><h2>Questions</h2><div class="faq">{faq_html}</div></div></section>
<section><div class="wrap"><div class="cta"><h2>See what customers see when they search for you</h2><p>Free 30-second scan of your Google listing, your website and the businesses around you — with what fixes it.</p><a class="btn btn-primary" href="{GRADE}">Grade my business</a></div></div></section>
<footer><div class="wrap"><div class="f-links">{footer}</div><div style="margin-bottom:8px"><a href="tel:+14375254646">+1 437-525-4646</a> · <a href="mailto:hello@barchata.com">hello@barchata.com</a> · Mon–Fri 9:00 am–6:00 pm ET · Toronto, Ontario, Canada · Serving Canada, US, Mexico and Latin America</div><div>© BarChata Corp · The register, the phone, the TVs and the loyalty program, in one place.</div></div></footer>
</body></html>
"""


def cards(items):
    return f'<div class="grid" data-n="{len(items)}">' + "".join(f'<div class="card">{"<div class=num>" + n + "</div>" if n else ""}<h3>{h}</h3><p>{p}</p></div>' for n, h, p in items) + "</div>"


def steps(items):
    return f'<div class="steps" data-n="{len(items)}">' + "".join(f'<div class="step"><h3>{h}</h3><p>{p}</p></div>' for h, p in items) + "</div>"


def sec(h, sub, inner, alt=False):
    return f'<section{" class=alt" if alt else ""}><div class="wrap"><h2>{h}</h2><p class="sub">{sub}</p>{inner}</div></section>'


PRODUCTS = {
    "/pos": dict(
        title="BarChata POS — the register that pays your customers back | BarChata",
        desc="A point-of-sale for bars, restaurants, cafés, salons and shops that earns loyalty Hearts on every bill, shows the guest a customer screen, prints to the kitchen and never charges a per-location contract.",
        eyebrow="BarChata Register · POS", h1="The register that <em>pays your customers back.</em>",
        lead="BarChata Register is a full point-of-sale — orders, tabs, split bills, kitchen tickets, printers, tips, reports — with loyalty built into the bill. Every sale earns the customer Hearts, so the people who just paid have a reason to come back.",
        body=sec("What's in the box", "Everything a counter or a floor needs, on an iPad or any tablet.", cards([
            ("", "Orders, tabs & split bills", "Open tabs with a card on file, split by seat or by item, Pay Your Part from the guest's own phone."),
            ("", "Customer screen", "The guest sees their bill, their Hearts and a tip screen that feels fair — no awkward flip of the tablet."),
            ("", "Kitchen & printers", "Tickets to the kitchen screen or printer by station; bar, grill and dessert get only their items."),
            ("", "Shift mode & staff PINs", "Clock in, cash drawer counts, voids by permission, tips split by shift."),
            ("", "Reports that read like English", "Sales by hour, item, staff and payment type, exported for your accountant."),
            ("", "Hearts on every bill", "Loyalty isn't a separate app your staff forget — it's the last line of the receipt."),
        ])) + sec("How it's different", "Most POS companies make money on your hardware, your processing and your contract. We make money when you keep a customer.", steps([
            ("Bring your own tablet", "Register runs in the browser on an iPad, Android tablet or a laptop. Printers and drawers you already own usually work."),
            ("Pick a plan, not a contract", "Month to month. Change plans or cancel from your dashboard."),
            ("Turn on what you need", "Phone, BarTV, online ordering, gift cards and bookings live in the same dashboard — one login, one bill."),
        ]), alt=True),
        faq=[("Does BarChata Register replace my current POS?", "Yes for most independent bars, restaurants, cafés, salons and shops: orders, tabs, kitchen tickets, printers, staff, tips and reports are all in it. Larger multi-site groups talk to our Enterprise team."),
             ("What hardware do I need?", "A tablet (iPad or Android) or a laptop for the register, and optionally a customer-facing screen, a receipt printer, a kitchen printer and a cash drawer. Most ESC/POS network printers work."),
             ("Is there a contract?", "No. Plans are monthly, per location, and you can change or cancel from your dashboard."),
             ("What are Hearts?", "Hearts are the loyalty points your customers earn on every bill and spend back with you. They sit in the BarChata app your customers already use for other local businesses, so there's no card to carry.")],
        ld_extra={"@type": "SoftwareApplication", "name": "BarChata Register", "applicationCategory": "BusinessApplication", "operatingSystem": "Web, iOS, Android", "url": "https://www.barchata.com/pos", "offers": {"@type": "Offer", "price": "0", "priceCurrency": "CAD"}}),
    "/phone": dict(
        title="BarChata Line — a business phone that's always answered | BarChata",
        desc="A real local or toll-free business number that rings your staff in order, texts back missed calls, takes bookings and messages with an AI assistant after close, and lives in your dashboard. From $29/mo, included on Pro and up.",
        eyebrow="BarChata Line · Business phone", h1="The phone that <em>never puts a customer on hold.</em>",
        lead="Keep your number or pick a new one. Calls ring the people on shift, in the order you choose; what nobody answers gets a text back and lands in your inbox. On Line AI, an assistant answers after close, takes the booking and sends you the summary.",
        body=sec("What it does", "Built for the counter that's busy at the exact moment the phone rings.", cards([
            ("", "Your number, real and local", "Local or toll-free numbers in Canada and the US, or move the number you've had for years."),
            ("", "Who rings, and when", "Ring everyone, ring in order, only staff who are clocked in, or straight to the assistant after hours."),
            ("", "Missed call → text back", "The caller gets a text within seconds with your hours, menu or booking link. Nobody hangs up and calls the place next door."),
            ("", "Shared inbox", "Texts, voicemails and callbacks in one thread per customer, with their name from your loyalty program."),
            ("", "AI assistant (Line AI)", "Answers in your voice, knows your hours and menu, takes reservations and messages, hands off to a human when asked."),
            ("", "911 ready", "Each number carries your address for emergency calls, as the law requires."),
        ])) + sec("Pricing", "Pay for the plan; minutes and texts are included. Extra use is 2¢ a minute and 1.5¢ a text, billed on the 1st.", cards([
            ("$29/mo", "Line", "1 number · 500 min · 1,000 texts · ring list and text-back. Included on Pro."),
            ("$79/mo", "Line Pro", "3 numbers · 1,500 min · 3,000 texts · shared inbox. Included on Elite."),
            ("$149/mo", "Line AI", "3 numbers · 3,000 min · 6,000 texts · AI assistant after hours. Included on Enterprise."),
        ]) + '<p class="disc">Extra numbers $5/mo · toll-free $9/mo. Keep-your-number transfers are free.</p>', alt=True),
        faq=[("Can I keep my current number?", "Yes. Start with a BarChata number today and forward your old one to it, or ask us to move (port) the number — usually 5–10 business days, free."),
             ("Does it work on my staff's own phones?", "Yes. Each person on the ring list gets the call on their own mobile with a whisper saying who it's for, so they know to answer as the business."),
             ("Who answers after close?", "Your choice: voicemail, a forward number, or on Line AI the assistant, which takes bookings and messages and texts you a summary."),
             ("Is Line included in a plan?", "Line is included on Pro, Line Pro on Elite and Line AI on Enterprise. On Freemium and Starter it's an add-on from $29/mo.")],
        ld_extra={"@type": "Product", "name": "BarChata Line", "description": "Business phone with ring lists, missed-call text-back, shared inbox and an AI assistant.", "offers": [{"@type": "Offer", "name": "Line", "price": "29", "priceCurrency": "CAD"}, {"@type": "Offer", "name": "Line Pro", "price": "79", "priceCurrency": "CAD"}, {"@type": "Offer", "name": "Line AI", "price": "149", "priceCurrency": "CAD"}]}),
    "/bartv": dict(
        title="BarTV — your TVs sell for you | BarChata",
        desc="Turn the TVs you already own into a channel: live specials, happy-hour countdowns, your sales counters, sports scores, trivia and community shout-outs, run from your BarChata dashboard.",
        eyebrow="BarTV · In-venue screens", h1="Your TVs, <em>finally working for you.</em>",
        lead="BarTV runs on any TV with a browser stick. Your specials, happy-hour clocks, live Hearts counters and the games your room plays — scheduled from the same dashboard as your register, so what's on the screen is what's on the menu.",
        body=sec("What's on", "A channel built from your business, not stock footage.", cards([
            ("", "Specials & happy hour", "Looks that change with the clock: the 4–6 board flips itself on and off."),
            ("", "Live counters", "Hearts earned tonight, top regulars, a sales goal thermometer the room can cheer for."),
            ("", "Arena", "Sports scores, trivia and venue-vs-venue games your guests play from their phones."),
            ("", "Your community", "Shout-outs, events, the band on Friday, the fundraiser on Sunday."),
            ("", "Scheduling", "Build a loop per day-part; the kitchen screen and the bar TVs can show different things."),
            ("", "No new hardware", "A $40 streaming stick or any smart TV browser. Register tablets can mirror a look too."),
        ])) + sec("Pricing", "Three screens included; more are $10/mo each.", cards([
            ("Included", "Elite & Enterprise", "Three screens, no BarChata branding on your loop (your choice)."),
            ("$50/mo", "Pro", "Three screens, one BarChata slot per loop."),
            ("—", "Starter & Freemium", "BarTV comes with Pro and up. Grade your business to see the whole picture."),
        ]), alt=True),
        faq=[("What do I need to run BarTV?", "Any TV with a browser: a smart TV, a Chromecast with Google TV, an Amazon stick or a small PC. Open the screen link, and it stays on."),
             ("Can each TV show something different?", "Yes. Each screen gets its own loop, so the bar, the patio and the kitchen can each show what fits."),
             ("Does it need staff attention?", "No. Looks are scheduled by time and day; happy hour starts and ends itself. Staff can push a one-off (a sold-out item, a last call) from the register.")],
    ),
    "/loyalty": dict(
        title="Hearts loyalty — a program your customers already carry | BarChata",
        desc="Loyalty built into the bill: customers earn Hearts at your register and spend them back with you, in the BarChata app they already use at other local businesses. No cards, no separate app, no staff training.",
        eyebrow="Hearts · Loyalty", h1="Know your regulars. <em>Bring them back.</em>",
        lead="Punch cards get lost and loyalty apps get deleted. Hearts live in the app your customers already open for other places in town — so your program starts with members on day one, and every bill at your register adds to it.",
        body=sec("How Hearts work", "Simple for the guest, automatic for staff, measurable for you.", steps([
            ("They pay, they earn", "Hearts land on the customer's account from the register, the QR on the table or the order online. No card to scan."),
            ("You see who came back", "Your dashboard shows new vs returning, how often, what they order and who's gone quiet."),
            ("You bring them back", "Campaigns by text, email or BarTV: double Hearts on Tuesdays, a birthday round, win-back for the regular you haven't seen in a month."),
        ])) + sec("Why it works better than a card", "", cards([
            ("", "Members on day one", "Your customers already have BarChata for other businesses. Claiming your listing puts you in front of them."),
            ("", "Hearts included in your plan", "Starter includes 2,500 Hearts a month to give out, Pro 5,000, Elite 7,500. Freemium can start with a one-time 5,000."),
            ("", "Referrals built in", "A guest invites a friend; both earn. Your best customers become your sales team."),
            ("", "Gift cards & bookings earn too", "Everything that touches money can touch Hearts, so the program never has a gap."),
        ]), alt=True),
        faq=[("Do my customers need a new app?", "They need the BarChata app once — the same one they use at other local businesses. Many already have it, which is why your program isn't empty on launch day."),
             ("Who pays for the Hearts?", "Your plan includes a monthly Hearts allowance. You decide how generous to be per bill; the dashboard shows what it cost and what it brought back."),
             ("Can I run it without the POS?", "Yes. Hearts work from a QR at the counter or from the Register app on a phone, with your current POS in place. Most businesses switch the register later.")],
    ),
    "/online-ordering": dict(
        title="BarGrub online ordering — your menu, your customers, 10% not 30% | BarChata",
        desc="Online ordering for pickup from your own page and the BarChata app, paid at your register, earning Hearts. 10% per order, no delivery-app commissions, no tablet on the counter.",
        eyebrow="BarGrub · Online ordering", h1="Your menu online, <em>without giving a third of it away.</em>",
        lead="BarGrub puts your menu on your own ordering page and in the BarChata app your customers already carry. Orders arrive on your register with their own chime, the customer earns Hearts, and you keep the customer — their name, their history, their next visit.",
        body=sec("What you get", "", cards([
            ("10%", "Per order, that's it", "No monthly fee for ordering, no tablet rental, no marketing surcharge. Delivery, when you turn it on, is paid by the guest."),
            ("", "Orders on your register", "Accept with one tap; unaccepted orders cancel themselves after five minutes so nobody waits on a ghost."),
            ("", "Your customer, not theirs", "Every order is a known customer in your dashboard with Hearts, not an anonymous ticket from an app."),
            ("", "Menu synced", "One menu for the register, the QR at the table and online. 86 an item once and it's gone everywhere."),
            ("", "Pickup first, delivery next", "Start with pickup paid at the register; online payment and delivery are rolling out to pilot venues."),
            ("", "Promoted in the app", "Your specials and Hearts promos appear to the people nearby who already use BarChata."),
        ])),
        faq=[("How is 10% different from the delivery apps?", "Delivery apps commonly take a large cut of each order and keep the customer relationship. BarGrub takes 10%, the order is yours, and the customer is in your loyalty program."),
             ("Do I need a separate tablet?", "No. Orders arrive on your BarChata Register with a distinct chime, or on any phone with the dashboard open."),
             ("Can I use it with another POS?", "Yes. Orders can be taken on a phone or tablet running the Register app alongside your current POS.")],
        ld_extra={"@type": "Service", "name": "BarGrub online ordering", "provider": {"@id": "https://www.barchata.com/#org"}, "areaServed": "CA", "description": "Online pickup ordering for restaurants, bars and cafés at 10% per order."}),
    "/gift-cards": dict(
        title="Digital gift cards for your business — sold from your register and your page | BarChata",
        desc="Sell digital gift cards from your register, your website and the BarChata app. Redeem at the register, track balances, earn Hearts on the purchase. Included on Starter and up.",
        eyebrow="Gift cards", h1="Gift cards that <em>bring in two customers.</em>",
        lead="The buyer and the receiver both end up in your loyalty program. Sell cards at the counter or online, text them to the recipient, redeem them from the register with the balance tracked for you.",
        body=sec("How it works", "", steps([
            ("Sell", "At the register, from a link on your site or Instagram, or in the BarChata app. Any amount."),
            ("Send", "The card arrives by text or email with your branding and a code. No plastic to stock."),
            ("Redeem", "Scan or type the code at the register; partial redemptions keep the balance. Reports show sold, redeemed and outstanding."),
        ])) + sec("Why ours", "", cards([
            ("", "Both people join", "The buyer earns Hearts on the purchase; the recipient earns on the visit. Two members from one sale."),
            ("", "No card fees", "Included on Starter and up. You pay card processing, nothing else."),
            ("", "Promos", "Holiday bonuses (buy $50, get $10) are a switch, not a project."),
        ]), alt=True),
        faq=[("Do gift cards expire?", "Balances don't expire. Promotional bonus amounts can carry an expiry you set, where local law allows."),
             ("Can I sell them without the BarChata POS?", "Yes. Sales happen from your dashboard or the link; redemptions can be recorded from the Register app on a phone next to your current POS."),
             ("Which plans include gift cards?", "Starter, Pro, Elite and Enterprise. Freemium businesses can add them when they move to a plan.")],
    ),
}

VS = {
    "/vs/toast": ("Toast", "restaurants", [
        ("Loyalty on every bill, in an app customers already carry", "y", "Loyalty is an add-on module with its own program"),
        ("Business phone with text-back and AI assistant in the same dashboard", "y", "Phone and AI answering sold separately"),
        ("Bring your own iPad or Android tablet", "y", "Toast runs on Toast hardware"),
        ("Month to month, cancel from the dashboard", "y", "Multi-year agreements are common for hardware bundles"),
        ("Free listing and ordering in a consumer app", "y", "Toast's app is restaurant-only ordering"),
        ("Built for bars, cafés, salons, gyms and shops too", "y", "Restaurant-focused"),
        ("Scale of integrations and payroll", "n", "Toast's ecosystem is larger today"),
    ], "Toast is a strong, restaurant-only platform with its own hardware and a big integration marketplace. BarChata is for any business with regulars — restaurant or not — and puts loyalty, the phone and your TVs in the same bill as the register, month to month, on tablets you already own."),
    "/vs/square": ("Square", "any small business", [
        ("Loyalty included and tied to a shared consumer app", "y", "Square Loyalty is a separate monthly add-on per location"),
        ("Business phone with ring lists, text-back and AI", "y", "No phone product"),
        ("TV screens (BarTV) and in-venue games", "y", "Not offered"),
        ("Free Google-listing and website scan with a report", "y", "Not offered"),
        ("Local sales rep and onboarding in Canada", "y", "Self-serve"),
        ("Free POS tier", "y", "Square's free tier is well known; ours is the Freemium listing + Register"),
        ("Payments hardware range", "n", "Square's reader lineup is broader"),
    ], "Square is the easy default for taking payments. Where it stops is the second visit: loyalty, the phone, the screens and the marketing are extra tools or someone else's. BarChata starts from the repeat customer and gives you the register as part of that."),
    "/vs/owner": ("Owner.com", "restaurants", [
        ("Point of sale included", "y", "Owner is a website + online ordering layer on top of your POS"),
        ("Business phone with AI answering", "y", "Not core"),
        ("Loyalty in a shared consumer app (members on day one)", "y", "Loyalty is per-restaurant, on their site"),
        ("TVs, gift cards, bookings, staff tools in one dashboard", "y", "Website, ordering and marketing focused"),
        ("Free website & SEO grader", "y", "Owner also offers a free grader"),
        ("Works for non-restaurants", "y", "Restaurants only"),
        ("Website building", "y", "Owner's websites and SEO are its strength; ours comes with a plan and our team"),
    ], "Owner.com does one thing well: a restaurant website with commission-free ordering and marketing. BarChata covers that ground — site, ordering at 10%, SEO help — and the rest of the operation too: the register, the phone, the screens, loyalty that's shared across local businesses. Grade your business on both and compare the reports."),
    "/vs/lightspeed": ("Lightspeed", "restaurants and retail", [
        ("Loyalty built into every bill and a shared consumer app", "y", "Loyalty is a separate module"),
        ("Business phone with AI assistant", "y", "Not offered"),
        ("TV screens and games for the room", "y", "Not offered"),
        ("Month to month on your own tablets", "y", "Plans and hardware vary by region and tier"),
        ("Canadian company, Canadian support", "y", "Also Canadian (Montréal)"),
        ("Deep retail inventory and multi-location reporting", "n", "Lightspeed's retail inventory is deeper"),
        ("eCommerce storefront", "n", "Lightspeed has a full online store product"),
    ], "Lightspeed is a serious POS for retailers and restaurant groups with deep inventory needs. If you're a local business whose growth comes from people coming back, BarChata gives you the register plus everything that makes them come back — loyalty, phone, screens, ordering — in one plan."),
}


def vs_page(slug, name, who, rows, verdict):
    tbl = "".join(f'<tr><td>{f}</td><td class="{"y" if ok == "y" else "n"}">{"✓ Yes" if ok == "y" else "Partly / no"}</td><td>{them}</td></tr>' for f, ok, them in rows)
    body = sec(f"BarChata vs {name}, side by side", f"For {who} deciding between the two. Competitor details are from their public materials and change often; check {name}'s site for current plans and pricing.",
               f'<div class="tbl"><table><thead><tr><th>What matters</th><th>BarChata</th><th>{name}</th></tr></thead><tbody>{tbl}</tbody></table></div>') + \
           sec("The short version", "", f'<div class="card"><p style="font-size:17px;color:var(--text)">{verdict}</p></div>', alt=True) + \
           sec("Switching is a Tuesday, not a project", "", steps([
               ("Grade your business", "Run the free scan. You'll see what customers see on Google, your site and against the neighbours."),
               ("Claim your listing", "Free, forever. Hearts can start at the counter next to your current system."),
               ("Move the register when ready", "Menu import, staff PINs and printers set up with your rep. Keep your phone number; we'll move it."),
           ]))
    faq = [(f"Can I use BarChata alongside {name}?", f"Yes. Many businesses start with the free listing, Hearts at the counter and BarChata Line while keeping {name} as the register, then switch the register when they're ready."),
           ("Is there a contract?", "No. Plans are monthly, per location, with 15% off for annual."),
           ("Will you move my data?", "Menus, items and customer lists can be imported; your rep does it with you during onboarding.")]
    return page(slug, f"BarChata vs {name} — POS, loyalty and phone compared | BarChata",
                f"How BarChata compares with {name} for {who}: loyalty on every bill, a business phone with AI, TV screens, online ordering and a month-to-month register on your own tablets.",
                f"BarChata <em>vs {name}</em>", f"Both will take a payment. The question is what happens after — whether the customer comes back, whether the phone gets answered, and what it all costs you a month.", f"Compare · {name}", body, faq)

COUNTRIES = {
    "CA": ("Canada", "/canada", "CAD", "Built in Canada, priced in CAD, supported in English and French.", "Starter is $150/month, Pro $300 and Elite $500 per location, with 15% off annually and no contract."),
    "US": ("United States", "/usa", "USD", "Built in Canada and available across the US, with support in English and Spanish.", "Plans start at $150/month per location, with 15% off annually and no contract."),
    "MX": ("Mexico", "/mexico", "MXN", "Available in Mexico with support in Spanish and English.", "Plans start at the equivalent of $150 USD/month per location, with 15% off annually and no contract."),
}

# (slug, city, region, country code, listed, bars, restaurants+cafés, neighbourhoods or "")  — directory counts, Dec 27, 2026
CITIES = [
    ("/toronto", "Toronto", "Ontario", "CA", 24000, 2290, 12900, "King West, Queen West, Ossington, the Danforth, Kensington, Leslieville, Liberty Village, Yorkville, Little Italy and the Junction"),
    ("/mississauga", "Mississauga", "Ontario", "CA", 5400, 300, 2900, "Port Credit, Streetsville, Square One, Clarkson, Cooksville and Heartland"),
    ("/brampton", "Brampton", "Ontario", "CA", 2500, 120, 1330, "Downtown Brampton, Bramalea, Mount Pleasant and Queen Street"),
    ("/vaughan", "Vaughan", "Ontario", "CA", 2380, 118, 1080, "Woodbridge, Thornhill, Maple, Kleinburg and the Vaughan Metropolitan Centre"),
    ("/markham", "Markham", "Ontario", "CA", 2250, 90, 1150, "Unionville, Markham Village, Thornhill and First Markham Place"),
    ("/ottawa", "Ottawa", "Ontario", "CA", 1750, 285, 610, "the ByWard Market, Elgin Street, Westboro, the Glebe, Hintonburg and Little Italy"),
    ("/richmond-hill", "Richmond Hill", "Ontario", "CA", 1670, 62, 850, "Yonge Street, Oak Ridges and Hillcrest"),
    ("/oakville", "Oakville", "Ontario", "CA", 1530, 93, 690, "Downtown Oakville, Kerr Village, Bronte and Uptown Core"),
    ("/london-ontario", "London", "Ontario", "CA", 1190, 131, 410, "Richmond Row, Downtown, Old East Village and Wortley Village"),
    ("/calgary", "Calgary", "Alberta", "CA", 880, 110, 100, "17th Avenue, Inglewood, Kensington, Stephen Avenue, Mission and Bridgeland"),
    ("/edmonton", "Edmonton", "Alberta", "CA", 840, 103, 102, "Whyte Avenue, Downtown, 124 Street and Old Strathcona"),
    ("/halifax", "Halifax", "Nova Scotia", "CA", 690, 76, 167, "Argyle Street, the Waterfront, Quinpool Road and Dartmouth"),
    ("/winnipeg", "Winnipeg", "Manitoba", "CA", 670, 84, 94, "the Exchange District, Osborne Village, Corydon Avenue and the Forks"),
    ("/vancouver", "Vancouver", "British Columbia", "CA", 640, 120, 97, "Gastown, Yaletown, Main Street, Commercial Drive, Kitsilano and the West End"),
    ("/hamilton", "Hamilton", "Ontario", "CA", 610, 82, 114, "James Street North, Locke Street, Hess Village and Westdale"),
    ("/milton", "Milton", "Ontario", "CA", 590, 37, 289, "Main Street and Old Milton"),
    ("/montreal", "Montréal", "Quebec", "CA", 590, 105, 77, "the Plateau, Mile End, Old Montreal, Griffintown, Saint-Henri and the Village"),
    ("/saskatoon", "Saskatoon", "Saskatchewan", "CA", 550, 71, 100, "Broadway, Riversdale and Downtown"),
    ("/regina", "Regina", "Saskatchewan", "CA", 550, 65, 94, "the Warehouse District, Downtown and Cathedral Village"),
    ("/kelowna", "Kelowna", "British Columbia", "CA", 540, 71, 116, "Bernard Avenue, the Cultural District and Pandosy Village"),
    ("/windsor", "Windsor", "Ontario", "CA", 530, 93, 73, "Ouellette Avenue, Walkerville and Erie Street"),
    ("/victoria", "Victoria", "British Columbia", "CA", 470, 75, 81, "Downtown, the Inner Harbour, Fernwood and Cook Street Village"),
    ("/kitchener-waterloo", "Kitchener–Waterloo", "Ontario", "CA", 460, 53, 113, "Downtown Kitchener, Uptown Waterloo and Belmont Village"),
    ("/miami", "Miami", "Florida", "US", 750, 142, 177, "Wynwood, Brickell, South Beach, Little Havana and Coconut Grove"),
    ("/new-york", "New York", "New York", "US", 600, 83, 139, "Manhattan, Brooklyn, Queens and the Bronx"),
    ("/san-francisco", "San Francisco", "California", "US", 530, 117, 87, "the Mission, SoMa, North Beach, the Marina and Hayes Valley"),
    ("/houston", "Houston", "Texas", "US", 530, 112, 90, "Montrose, the Heights, Midtown, EaDo and Rice Village"),
    ("/chicago", "Chicago", "Illinois", "US", 530, 119, 93, "Wicker Park, Logan Square, River North, Lincoln Park and the West Loop"),
    ("/atlanta", "Atlanta", "Georgia", "US", 515, 110, 84, "Midtown, Buckhead, Old Fourth Ward, Inman Park and East Atlanta"),
    ("/las-vegas", "Las Vegas", "Nevada", "US", 510, 97, 91, "the Strip, Downtown, the Arts District and Summerlin"),
    ("/seattle", "Seattle", "Washington", "US", 500, 114, 87, "Capitol Hill, Ballard, Fremont, Belltown and Pioneer Square"),
    ("/denver", "Denver", "Colorado", "US", 500, 116, 79, "LoDo, RiNo, Capitol Hill, Highlands and South Broadway"),
    ("/new-orleans", "New Orleans", "Louisiana", "US", 490, 115, 88, "the French Quarter, Marigny, Bywater, Uptown and the Warehouse District"),
    ("/austin", "Austin", "Texas", "US", 480, 116, 83, "South Congress, East Austin, Rainey Street, Sixth Street and the Domain"),
    ("/nashville", "Nashville", "Tennessee", "US", 480, 113, 91, "Broadway, the Gulch, East Nashville, 12 South and Germantown"),
    ("/los-angeles", "Los Angeles", "California", "US", 460, 110, 18, "Downtown, Silver Lake, Venice, West Hollywood and Koreatown"),
    ("/boston", "Boston", "Massachusetts", "US", 460, 98, 73, "the North End, Back Bay, the Seaport, Fenway and Cambridge"),
    ("/phoenix", "Phoenix", "Arizona", "US", 450, 91, 98, "Roosevelt Row, Arcadia, Old Town Scottsdale and Downtown Tempe"),
    ("/mexico-city", "Mexico City", "CDMX", "MX", 620, 113, 102, "Roma, Condesa, Polanco, Coyoacán, Juárez and the Centro Histórico"),
    ("/guadalajara", "Guadalajara", "Jalisco", "MX", 615, 117, 107, "Chapultepec, Colonia Americana, Tlaquepaque, Zapopan and the Centro"),
    ("/cancun", "Cancún", "Quintana Roo", "MX", 590, 113, 116, "the Hotel Zone, Downtown, Puerto Juárez and Playa del Carmen"),
]


def city_page(slug, name, region, cc, listed, bars, rest, hoods):
    country, curl, cur, support_line, price_line = COUNTRIES[cc]
    cname = "the United States" if cc == "US" else country
    cshort = "US" if cc == "US" else country
    n = f"{listed:,}+"
    where = f"across {hoods}" if hoods else f"across {name}"
    body = sec(f"Already on the map in {name}", f"BarChata Social lists {n} bars, restaurants, cafés and shops in {name} today — including about {bars:,} bars and pubs and {rest:,} restaurants and cafés {where}. Claiming yours is free and takes two minutes.", cards([
        (n, "Places listed", "Your business is very likely already here. Claim it to control the photos, hours, menu and offers people see."),
        ("$0", "To start", "Free listing, free Register, Hearts at the counter. Paid plans only when you want the phone, screens and marketing."),
        ("1", "Dashboard", "Register, phone, TVs, loyalty, bookings, ordering and gift cards in one place, one bill, month to month."),
    ])) + sec(f"What {name} owners run on BarChata", "One dashboard, one bill, month to month.", steps([
        ("Register (POS)", "Orders, tabs, split bills, kitchen tickets and a customer screen on the tablet you already own. Loyalty Hearts on every receipt."),
        ("BarChata Line", f"A {name} business number that rings the right people, texts back missed calls and lets an AI assistant take bookings when nobody can pick up."),
        ("BarTV", "Your TVs show specials, the live Hearts leaderboard, trivia and the game — and change by schedule."),
        ("Hearts loyalty", "Customers earn in the free BarChata Social app — no cards, no new app for your staff to learn."),
    ]), alt=True) + sec(f"Why {name} businesses switch", "The reasons we hear most on first calls.", cards([
        ("", "No contract, no hardware lock-in", "Plans are monthly per location. Tablets, printers and drawers you own usually work."),
        ("", "Loyalty that customers actually carry", f"BarChata Social is one app for every place in {name} that uses it — not another card for a wallet."),
        ("", "The phone gets answered", "Missed calls become texts and bookings instead of a voicemail nobody checks."),
        ("", "Local pricing and support", support_line),
    ])) + sites_block(slug, name) + f'<section class="alt"><div class="wrap"><p class="sub" style="margin:0">BarChata in {cname}: <a href="{curl}" style="color:var(--orange)">see every {cshort} city →</a></p></div></section>'
    faq = [(f"Is BarChata available in {name}?", f"Yes. BarChata Social already lists {n} places in {name}, and BarChata Biz — the register, phone, screens and loyalty — is available across {region}."),
           (f"How much does a POS cost for a {name} bar or restaurant?", f"The Register itself is free with a listing. {price_line} See the plans below."),
           ("Do I need new hardware?", "Usually not. Register runs in the browser on an iPad, Android tablet or laptop; most receipt printers and cash drawers connect."),
           ("Can I keep my phone number?", "Yes. BarChata Line ports your existing number or adds a new local one.")]
    return page(slug, f"POS, loyalty and business phone for {name} bars, restaurants and shops | BarChata",
                f"BarChata in {name}: a point of sale with loyalty on every bill, a business phone with AI answering, BarTV screens and a free listing already seen by {name} customers. {n} {name} places listed. No contract.",
                f"{name}'s register, phone and loyalty program — <em>in one.</em>",
                f"BarChata is built for the businesses that run on regulars. In {name} that's {n} bars, restaurants, cafés, salons, gyms and shops already on the map — and a team to get yours set up.",
                f"BarChata · {name}, {region}", body, faq,
                ld_extra={"@type": "Service", "name": f"BarChata POS and loyalty in {name}", "serviceType": "Point of sale, loyalty program and business phone for local businesses",
                          "provider": {"@id": "https://www.barchata.com/#org"}, "areaServed": {"@type": "City", "name": name, "containedInPlace": {"@type": "AdministrativeArea", "name": region, "containedInPlace": {"@type": "Country", "name": country}}}},
                cta_label=f"Claim my {name} business — free")


def sites_block(slug, name):
    """Dec 28, 2026: every {city} page links to /sites/{city} (crawlable) and shows the newest sites live."""
    return f'<section><div class="wrap"><h2>{name} places with their website on BarChata</h2><p class="sub">Each one is a real business page — menu, hours, specials, photos and online ordering — built from BarChata Biz. <a href="/sites{slug}" style="color:var(--orange)">See all {name} sites →</a></p>' \
           f'<div class="dir" id="bc-sites" data-city="{name}"></div>' \
           f'<script>(function(){{var g=document.getElementById("bc-sites");fetch("/api/sites-dir?format=json&city="+encodeURIComponent(g.dataset.city)).then(function(r){{return r.json()}}).then(function(j){{var L=(j.sites||[]).slice(0,6);if(!L.length){{g.outerHTML=\'<p class="sub" style="margin-top:8px">Be the first {name} business here — <a href="{SIGNUP}" style="color:var(--orange)">start free</a>.</p>\';return}}g.innerHTML=L.map(function(s){{return \'<a href="\'+s.url+\'"><div class="ph" style="\'+(s.image?"background-image:url(\'"+s.image+"\')":"")+\'"></div><div class="tx"><b>\'+s.name+\'</b><span>\'+[s.category,s.city].filter(Boolean).join(" · ")+\'</span></div></a>\'}}).join("")}}).catch(function(){{g.remove()}})}})()</script></div></section>'


def country_page(cc):
    country, slug, cur, support_line, price_line = COUNTRIES[cc]
    rows = [c for c in CITIES if c[3] == cc]
    total = sum(c[4] for c in rows)
    links = "".join(f'<a class="city" href="{s}"><b>{nm}</b><span>{n:,}+ places · {rg}</span></a>' for s, nm, rg, _, n, *_ in rows)
    body = sec(f"BarChata across {country}", f"{total:,}+ bars, restaurants, cafés and shops listed in these {len(rows)} cities alone — and every other town in {country} can claim a free listing today.", f'<div class="cities">{links}</div>') + \
           sec("The same platform everywhere", support_line, steps([
               ("Register (POS)", "Point of sale with loyalty Hearts on every bill, on the tablets you already own."),
               ("BarChata Line", "A local business number with ring lists, missed-call text-back and an AI assistant."),
               ("BarTV + Hearts", "Screens that sell for you, and a loyalty program in an app customers already carry."),
           ]), alt=True)
    faq = [(f"Is BarChata available everywhere in {country}?", f"Yes. Any business in {country} can claim its free listing and start the Register today; onboarding and support are remote, with local reps in the larger cities."),
           ("What does it cost?", f"The listing and Register are free. {price_line}"),
           ("What languages is support in?", "English, French, Portuguese and Spanish.")]
    html = page(slug, f"BarChata in {country} — POS, loyalty and business phone for bars, restaurants and shops | BarChata",
                f"BarChata across {country}: point of sale with loyalty on every bill, a business phone with AI answering, BarTV screens and a free listing. {total:,}+ places listed in {len(rows)} cities. No contract.",
                f"BarChata in <em>{country}.</em>",
                f"The register, the phone, the TVs and the loyalty program, in one dashboard — for every {country} business that runs on repeat customers.",
                f"BarChata · {country}", body, faq,
                ld_extra={"@type": "Service", "name": f"BarChata in {country}", "provider": {"@id": "https://www.barchata.com/#org"}, "areaServed": {"@type": "Country", "name": country}},
                cta_label="Claim my business — free")
    if cc == "US":
        for a, b in (("in United States", "in the United States"), ("across United States", "across the United States"), ("every United States business", "every US business"), ("town in United States", "town in the US"), ("everywhere in United States", "everywhere in the United States"), ("business in United States", "business in the US"), ("BarChata · United States", "BarChata · USA")):
            html = html.replace(a, b)
    return html


def about_page():
    slug = "/about"
    body = sec("What BarChata is", "A Toronto software company, founded in 2025, building one platform for the businesses that live on repeat customers.", cards([
        ("", "BarChata Biz", "The owner's dashboard: Register (point of sale), Hearts loyalty, BarChata Line (business phone with an AI assistant), BarTV screens, bookings, online ordering, gift cards and marketing."),
        ("", "BarChata Social", "The free consumer app on the App Store and Google Play. People find places nearby, check in, earn Hearts and see what's on tonight."),
        ("", "BarChata Partners", "The affiliate and sales-partner program that brings BarChata to businesses across Canada and the US."),
        ("", "BarChata Marketplace", "Jobs, suppliers and services for the hospitality trade."),
    ])) + sec("How we work", "Three rules every product follows.", steps([
        ("Every business type", "Bars and restaurants first, but the same register, phone and loyalty work for cafés, salons, barbers, gyms, studios and shops."),
        ("No contract", "Monthly plans per location. Bring your own tablets. Cancel from the dashboard."),
        ("Three countries, four languages", "Headquartered in Toronto; serving Canada, the United States and Mexico, with support in English, French, Portuguese and Spanish."),
    ]), alt=True) + sec("Contact", "Sales, partnerships and press.", cards([
        ("", "Sales", 'hello@barchata.com'),
        ("", "Support", 'support@barchata.com · <a href="/support" style="color:var(--orange)">Help centre</a>'),
        ("", "Partners", '<a href="https://partners.barchata.com" style="color:var(--orange)">partners.barchata.com</a>'),
    ]))
    faq = [("Where is BarChata based?", "Toronto, Ontario, Canada. BarChata Corp. is a Canadian corporation."),
           ("Is BarChata the same as Bachata?", "No — BarChata is a software company for bars, restaurants and local businesses. The name is Bar + Chata. Bachata is a Dominican dance and music style."),
           ("Who uses BarChata?", "Independent bars, restaurants, cafés, salons, gyms and shops, and multi-location groups, mainly across Ontario and Canada, with the US next.")]
    return page(slug, "About BarChata — the Toronto company behind the register, the phone and Hearts | BarChata",
                "BarChata Corp. is a Toronto software company founded in 2025. BarChata Biz gives local businesses a POS, loyalty, a business phone with AI, TV screens and online ordering in one dashboard; BarChata Social is the free app their customers use.",
                "The company behind <em>BarChata.</em>",
                "BarChata is a Toronto software company founded in 2025. We build one platform for the businesses that live on repeat customers — the register, the phone, the TVs and the loyalty program — and the free app their customers already carry.",
                "About BarChata Corp.", body, faq, ld_extra={"@type": "AboutPage", "url": "https://www.barchata.com/about", "mainEntity": {"@id": "https://www.barchata.com/#org"}}, cta_label="Start free")


SHELL_CSS = """
.dir{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;margin-top:28px}
.dir a{display:block;border:1px solid var(--border);border-radius:18px;overflow:hidden;background:var(--surface);color:inherit;transition:transform .15s,box-shadow .15s}
.dir a:hover{transform:translateY(-2px);box-shadow:0 14px 40px rgba(0,0,0,.08)}
.dir .ph{aspect-ratio:16/10;background:var(--bg-alt) center/cover no-repeat}
.dir .tx{padding:14px 16px 16px}.dir b{display:block;font-size:17px;letter-spacing:-.01em}.dir span{display:block;color:var(--text-2);font-size:13.5px;margin-top:3px}
.dir-cities{display:flex;flex-wrap:wrap;gap:8px;margin-top:18px}.dir-cities a{border:1px solid var(--border);border-radius:999px;padding:7px 14px;font-size:14px;color:var(--text-2);background:var(--surface)}.dir-cities a.on,.dir-cities a:hover{border-color:var(--orange);color:var(--orange)}
.dir-empty{border:1px dashed var(--border);border-radius:18px;padding:36px;text-align:center;color:var(--text-2);margin-top:28px}
@media(max-width:900px){.dir{grid-template-columns:repeat(2,1fr)}}@media(max-width:560px){.dir{grid-template-columns:1fr}}
"""

def shell_template():
    """Nav + hero + {{BODY}} + CTA + footer with the real CSS, for pages a Vercel function renders at request time
    (api/sites-dir.js). Placeholders: {{TITLE}} {{DESC}} {{URL}} {{EYEBROW}} {{H1}} {{LEAD}} {{BODY}} {{LD}} {{ROBOTS}}."""
    footer = "".join(f'<a href="{h}">{t}</a>' for h, t in FOOTER_LINKS)
    return f"""<!DOCTYPE html>
<html lang="en" data-theme="light">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>{{{{TITLE}}}}</title>
<meta name="description" content="{{{{DESC}}}}">
<link rel="canonical" href="{{{{URL}}}}">{{{{ROBOTS}}}}
<meta property="og:type" content="website"><meta property="og:url" content="{{{{URL}}}}"><meta property="og:title" content="{{{{TITLE}}}}"><meta property="og:description" content="{{{{DESC}}}}">
<meta property="og:image" content="https://www.barchata.com/assets/og-home.png"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="https://www.barchata.com/assets/og-home.png">
<meta name="theme-color" content="#F27D26">
<link rel="icon" href="/favicon.ico"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,600;9..40,700&display=swap" rel="stylesheet">
<script type="application/ld+json">{{{{LD}}}}</script>
{theme_js()}
<style>{CSS}{SHELL_CSS}</style>
</head>
<body>
<nav class="nav"><div class="nav-inner">
  <a href="/" class="brand"><img src="{LOGO}" alt="">BarChata</a>
  <div class="nav-links"><a href="/pos">POS</a><a href="/phone">Phone</a><a href="/loyalty">Loyalty</a><a href="/bartv">BarTV</a><a href="/online-ordering">Ordering</a><a href="/#pricing">Pricing</a><a href="/about">About</a></div>
  <div class="nav-right"><a class="btn btn-ghost" href="https://biz.barchata.com/login" style="padding:10px 14px">Sign in</a><button class="theme-btn" onclick="toggleTheme()" aria-label="Switch light or dark mode"><svg id="t-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"></svg></button><a class="btn btn-primary" href="{SIGNUP}" style="padding:10px 16px">Start free</a></div>
</div></nav>
<header class="hero"><div class="wrap"><div>
  <span class="eyebrow">{{{{EYEBROW}}}}</span>
  <h1>{{{{H1}}}}</h1>
  <p class="lead">{{{{LEAD}}}}</p>
</div></div></header>
{{{{BODY}}}}
<section><div class="wrap"><div class="cta"><h2>Your business could be on this list by tonight</h2><p>A free website built from your menu, hours and photos — on every BarChata plan, including the free one.</p><a class="btn btn-primary" href="{SIGNUP}">Start free</a></div></div></section>
<footer><div class="wrap"><div class="f-links">{footer}</div><div style="margin-bottom:8px"><a href="tel:+14375254646">+1 437-525-4646</a> · <a href="mailto:hello@barchata.com">hello@barchata.com</a> · Mon–Fri 9:00 am–6:00 pm ET · Toronto, Ontario, Canada · Serving Canada, US, Mexico and Latin America</div><div>© BarChata Corp · The register, the phone, the TVs and the loyalty program, in one place.</div></div></footer>
</body></html>
"""


def main():
    out = []
    (ROOT / "api" / "_shell.html").write_text(shell_template())
    for slug, p in PRODUCTS.items():
        html = page(slug, p["title"], p["desc"], p["h1"], p["lead"], p["eyebrow"], p["body"], p["faq"], p.get("ld_extra"), visual=PRODUCT_VISUAL.get(slug))
        path = ROOT / (slug.strip("/") + ".html"); path.write_text(html); out.append(slug)
    (ROOT / "vs").mkdir(exist_ok=True)
    for slug, (name, who, rows, verdict) in VS.items():
        path = ROOT / (slug.strip("/") + ".html"); path.write_text(vs_page(slug, name, who, rows, verdict)); out.append(slug)
    for slug, name, region, cc, listed, bars, rest, hoods in CITIES:
        (ROOT / (slug.strip("/") + ".html")).write_text(city_page(slug, name, region, cc, listed, bars, rest, hoods)); out.append(slug)
    for cc in COUNTRIES:
        (ROOT / (COUNTRIES[cc][1].strip("/") + ".html")).write_text(country_page(cc)); out.append(COUNTRIES[cc][1])
    (ROOT / "about.html").write_text(about_page()); out.append("/about")
    # sitemap
    sm = (ROOT / "sitemap.xml").read_text()
    today = "2026-12-27"
    add = "".join(f"  <url><loc>https://www.barchata.com{s}</loc><lastmod>{today}</lastmod><priority>{'0.6' if s.startswith('/vs') else '0.8'}</priority></url>\n" for s in out if f"barchata.com{s}<" not in sm)
    if add: (ROOT / "sitemap.xml").write_text(sm.replace("</urlset>", add + "</urlset>"))
    print("built", out)


if __name__ == "__main__":
    main()
