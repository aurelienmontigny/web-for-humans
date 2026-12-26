// Builds the site in docs/ from site/templates and site/i18n, in every language,
// plus the public lists in docs/lists. Static output: no scripts on the pages.
// Usage: npm run site            (publishes only accounts a human has checked)
//        npm run site -- --draft (also shows unchecked accounts, for local preview only)
//        npm run site -- --local (links keep their .html, so the pages open straight from the folder)
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const draft = process.argv.includes('--draft');
const local = process.argv.includes('--local');
const SITE = 'https://www.webforhumans.org';
const REPO = 'https://github.com/aurelienmontigny/web-for-humans';
const KOFI = 'https://ko-fi.com/aurelienmontigny';
const FIREFOX = 'https://addons.mozilla.org/firefox/addon/web-for-humans/'; // the extension on Firefox Add-ons; Mozilla sends each visitor to the page in their language
const PHOTO = 'https://aurelienvpm.com'; // Aurélien's photography site: photo credits link to it
const PRINTS = `${PHOTO}/salons-tirages`;
const ext = local ? '.html' : ''; // the host serves /block for block.html; linking there directly saves a redirect on every click
const LANGS = ['en', 'fr', 'es', 'de']; // the first one is served at the root
const PAGES = [{ id: 'index', key: 'i', nav: 'c.home' }, { id: 'block', key: 'b', nav: 'c.block' }, { id: 'resources', key: 'r', nav: 'c.resources' }, { id: 'method', key: 'm' }, { id: 'install', key: 'g' }]; // a page without nav is not among the links of the top bar: Method is in the footer, Install has its own button

const read = (p) => readFileSync(join(root, p), 'utf8');
const readJson = (p) => JSON.parse(read(p));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const today = new Date().toISOString().slice(0, 10);
const stamp = (p) => createHash('sha1').update(readFileSync(join(root, p))).digest('hex').slice(0, 8); // changes when the file does
const fill = (s, vars) => s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));

const domains = readJson('src/rules/domains.json');
const { platforms, accounts } = readJson('data/accounts.json');
const crawlers = readJson('data/ai-crawlers.json');
const resources = readJson('data/resources.json');
const en = readJson('site/i18n/en.json');

// --- public lists (the same for every language) -----------------------------------------------
const sets = [
  { id: 'ai-tools', key: 'tools', title: 'AI tool websites', list: domains.tools },
  { id: 'ai-services', key: 'services', title: 'AI services called by pages', list: domains.apis },
];
const formats = [
  // Adblock Plus, AdBlock and other blockers built on the same engine refuse a list whose first line is not this header. uBlock Origin and AdGuard skip it.
  { ext: 'ublock.txt', key: 'ublock', line: (d) => `||${d}^`, comment: '!', first: '[Adblock Plus 2.0]' },
  { ext: 'hosts.txt', key: 'hosts', line: (d) => `0.0.0.0 ${d}`, comment: '#' },
  { ext: 'domains.txt', key: 'domains', line: (d) => d, comment: '#' },
];
mkdirSync(join(root, 'docs/lists'), { recursive: true });
for (const set of sets) {
  const sorted = [...set.list].sort();
  for (const f of formats) {
    const head = [`Title: Web for Humans - ${set.title}`, `Homepage: ${SITE}/block`, `Last modified: ${today}`, `Entries: ${sorted.length}`, 'License: GPL-3.0-or-later']
      .map((l) => `${f.comment} ${l}`);
    writeFileSync(join(root, 'docs/lists', `${set.id}.${f.ext}`), [...(f.first ? [f.first] : []), ...head, '', ...sorted.map(f.line), ''].join('\n'));
  }
}

// --- the Chrome package offered on the Install page ---------------------------------------------
// The Chrome Web Store does not carry the extension yet, so the site hands out the release package itself:
// the zip `npm run package` wrote for this version. release/ stays on the machine that packaged it; the copy in docs/ is what the host serves.
const { version } = readJson('package.json');
const zipName = `web-for-humans-chrome-${version}.zip`;
const same = (a, b) => existsSync(a) && existsSync(b) && readFileSync(a).equals(readFileSync(b));
mkdirSync(join(root, 'docs/download'), { recursive: true });
if (existsSync(join(root, 'release', zipName)) && !same(join(root, 'release', zipName), join(root, 'docs/download', zipName))) copyFileSync(join(root, 'release', zipName), join(root, 'docs/download', zipName));
if (!existsSync(join(root, 'docs/download', zipName))) throw new Error(`docs/download/${zipName} is missing: run "npm run package", then build the site again`);
for (const f of readdirSync(join(root, 'docs/download'))) if (f !== zipName) rmSync(join(root, 'docs/download', f)); // one version on offer, never an older one beside it
const zipKb = Math.round(statSync(join(root, 'docs/download', zipName)).size / 1000);

// --- pages --------------------------------------------------------------------------------------
// Links to the photography site send this site's address as referrer, and nothing else, so its owner can see where visitors come from.
const out = (html) => html.replace(/<a href=(['"])(https:\/\/aurelienvpm\.com[^'"]*)\1>/g, '<a href="$2" referrerpolicy="origin">');
const css = `style.css?v=${stamp('docs/style.css')}`; // the stylesheet is cached for a long time, so its address changes with its content
const icon = `icon.svg?v=${stamp('docs/icon.svg')}`; // the mark, drawn once: sharp at any size
const iconPng = `icon.png?v=${stamp('docs/icon.png')}`; // for browsers that want a bitmap
const iconTouch = `icon-touch.png?v=${stamp('docs/icon-touch.png')}`; // phone home screens: square, they round it themselves
// What every page shares in its <head>. base is the path back to the site root.
const head = (base) => `<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#080a13">
<link rel="icon" href="${base}${iconPng}" sizes="128x128" type="image/png">
<link rel="icon" href="${base}${icon}" type="image/svg+xml">
<link rel="apple-touch-icon" href="${base}${iconTouch}">
<link rel="preload" href="${base}fonts/barlow-condensed-300.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="${base}fonts/barlow-condensed-500.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="${base}fonts/barlow-400.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${base}${css}">`;
const missing = [];
const unchecked = accounts.filter((a) => !a.checked);
const shown = draft ? accounts : accounts.filter((a) => a.checked);
const dir = (lang) => (lang === LANGS[0] ? '' : `${lang}/`);
const cleanUrl = (lang, page) => `${SITE}/${dir(lang)}${page === 'index' ? '' : page}`;

for (const lang of LANGS) {
  const strings = lang === 'en' ? en : readJson(`site/i18n/${lang}.json`);
  const rel = lang === LANGS[0] ? '' : '../'; // path back to the site root, so the pages work from any folder
  const vars = { root: rel, repo: REPO, issues: `${REPO}/issues`, kofi: KOFI, firefox: FIREFOX, photo: PHOTO, prints: PRINTS, block: `block${ext}`, method: `method${ext}`, resources: `resources${ext}`, install: `install${ext}`, zip: `${rel}download/${zipName}`, version, kb: zipKb };
  const t = (key) => {
    let s = strings[key];
    if (s == null) { missing.push(`${lang}: ${key}`); s = en[key] ?? key; }
    if (lang === 'fr') s = s.replace(/ ([:;!?»])/g, '\u00a0$1').replace(/« /g, '«\u00a0'); // French spacing
    return fill(s, vars);
  };
  const render = (tpl) => fill(tpl, vars)
    .replace(/\{cap:([^|}]+)\|([^|}]+)\|([^}]+)\}/g, (_, title, series, year) => `<a href="${PHOTO}">${esc(fill(t('c.cap'), { title, series, year }))}</a>`)
    .replace(/\{\{([\w.]+)\}\}/g, (_, key) => t(key));

  // The link Adblock Plus, AdBlock and AdGuard catch on any site to offer a subscription. uBlock Origin only catches it on a few sites, GitHub among them.
  const subscribe = (set, f) => `https://subscribe.adblockplus.org/?location=${encodeURIComponent(`${SITE}/lists/${set.id}.${f.ext}`)}&title=${encodeURIComponent(`Web for Humans - ${set.title}`)}`;
  const fileRow = (set, f) => `<li>${t(`b.fmt_${f.key}`)} <code>${SITE}/lists/${set.id}.${f.ext}</code> <span class="acts">${f.first ? `<a href="${esc(subscribe(set, f))}">${t('b.sub')}</a> ` : ''}<a href="${rel}lists/${set.id}.${f.ext}">${t('b.open')}</a></span></li>`;
  // On the page itself: the blocker format of each list, with its Subscribe link. The hosts and plain domain versions are for whole networks, and wait in that panel.
  const sitesHtml = sets.map((set) => `      <h3 class="gap">${t(`b.set_${set.key}_t`)}</h3>
      <p class="text">${t(`b.set_${set.key}_d`)} ${fill(t('b.entries'), { n: set.list.length, date: today })}</p>
      <ul class="files">
${formats.filter((f) => f.first).map((f) => `        ${fileRow(set, f)}`).join('\n')}
      </ul>`).join('\n');
  const netHtml = sets.map((set) => `            <h3>${t(`b.set_${set.key}_t`)}</h3>
            <ul class="files">
${formats.filter((f) => !f.first).map((f) => `              ${fileRow(set, f)}`).join('\n')}
            </ul>`).join('\n');

  const byPlatform = Object.entries(platforms).map(([id, p]) => ({ id, ...p, rows: shown.filter((a) => a.platform === id) }));
  const reason = (a) => esc(fill(t({ product: 'b.reason_product', division: 'b.reason_division' }[a.kind] ?? 'b.reason_company'), { name: a.name, owner: a.owner }));
  // One closed block per platform: the page stays short, and the summary line doubles as the index.
  const blocks = byPlatform.map((p) => (p.rows.length ? `      <details class="platform" id="${p.id}">
        <summary>${esc(p.name)} <span>${fill(t('b.acc_count'), { n: p.rows.length })}</span></summary>
        <table>
          <thead><tr><th>${t('b.th_account')}</th><th>${t('b.th_handle')}</th><th>${t('b.th_why')}</th></tr></thead>
          <tbody>
${p.rows.map((a) => `            <tr><td>${esc(a.name)}</td><td><a href="${esc(a.url ?? p.url.replace('{handle}', a.handle))}" target="_blank" rel="noopener nofollow">${a.handle ? `@${esc(a.handle)}` : esc(p.name)}</a></td><td>${reason(a)}${a.checked ? '' : ` <span class="note">${t('b.draft')}</span>`}</td></tr>`).join('\n')}
          </tbody>
        </table>
      </details>` : `      <p class="platform waiting">${esc(p.name)} <span>${t('b.acc_checking')}</span></p>`)).join('\n');
  const accountsHtml = `      <div class="platforms">\n${blocks}\n      </div>${shown.length ? '' : `\n      <p class="text">${t('b.acc_empty')}</p>`}`;

  // Resources: creators by the language they publish in (the page's own language first), guides, then tools by what they are for.
  const also = (e) => (e.more ? `<span class="note">${e.more.map((m) => `<a href="${esc(m.url)}">${esc(m.label)}</a>`).join(', ')}</span>` : '');
  const row = (e) => `          <div><dt><a href="${esc(e.url)}">${esc(e.name)}</a>${e.work ? ` <span class="work">${esc(e.work)}</span>` : ''}${e.tag ? ` <span class="tag">${esc(e.tag)}</span>` : ''}</dt><dd>${t(`r.e_${e.id}`)}${also(e)}</dd></div>`;
  const rows = (g) => `        <dl class="others links">
${resources.entries.filter((e) => e.group === g).map(row).join('\n')}
        </dl>`;
  const group = (g) => `      <div class="text">
        <h3 class="gap">${t(`r.g_${g}`)}</h3>${en[`r.g_${g}_p`] ? `\n        <p>${t(`r.g_${g}_p`)}</p>` : ''}
${rows(g)}
      </div>`;
  // A group that a narrow screen shows closed. The <details> holds only the title: what it opens is the block right after it,
  // so a wide screen can show every group open, in two columns, whatever the state of the switch.
  const fold = (g) => `        <div class="fold">
          <details><summary><h3>${t(`r.g_${g}`)}</h3> <span>${resources.entries.filter((e) => e.group === g).map((e) => esc(e.name)).join(', ')}</span></summary></details>
          <div class="inside">${en[`r.g_${g}_p`] ? `\n            <p>${t(`r.g_${g}_p`)}</p>` : ''}
${rows(g)}
          </div>
        </div>`;
  const creatorsHtml = `      <div class="cols">\n${[...resources.creatorGroups].sort((a, b) => (b === `cre_${lang}`) - (a === `cre_${lang}`)).map(group).join('\n')}\n      </div>`;
  const toolsHtml = `      <div class="cols folds">\n${resources.toolGroups.map(fold).join('\n')}\n      </div>`;
  // The guides name American helplines. The French page gives the French contacts instead; the numbers can be dialled from a phone.
  const contact = (h) => (h.url ? `<a href="${esc(h.url)}">${esc(h.name)}</a>` : h.tel ? `<a href="tel:${h.tel}">${esc(h.name)}</a>` : esc(h.name));
  const helpHtml = lang !== 'fr' ? '' : `
      <div>
        <h3 class="gap">${t('r.help_h')}</h3>
        <dl class="others links pair">
${resources.helpFr.map((h) => `          <div><dt>${contact(h)}</dt><dd>${t(`r.h_${h.id}`)}</dd></div>`).join('\n')}
        </dl>
        <p class="credit">${t('r.help_note')}</p>
      </div>`;
  const guidesHtml = `      <div class="text">\n${rows('guides')}\n      </div>${helpHtml}`;

  for (const page of PAGES) {
    const file = page.id === 'index' ? '' : `${page.id}${ext}`;
    const href = (id) => (id === 'index' ? './' : `${id}${ext}`);
    const body = render(read(`site/templates/${page.id}.html`)).replace('{accounts}', accountsHtml).replace('{sites}', sitesHtml).replace('{netfiles}', netHtml).replace('{creators}', creatorsHtml).replace('{guides}', guidesHtml).replace('{tools}', toolsHtml);
    const alternates = [...LANGS.map((l) => `<link rel="alternate" hreflang="${l}" href="${cleanUrl(l, page.id)}">`),
      `<link rel="alternate" hreflang="x-default" href="${cleanUrl(LANGS[0], page.id)}">`].join('\n');
    const html = `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(t(`${page.key}.title`))}</title>
<meta name="description" content="${esc(t(`${page.key}.desc`))}">
<meta property="og:title" content="${esc(t(`${page.key}.title`))}">
<meta property="og:description" content="${esc(t(`${page.key}.desc`))}">
<meta property="og:type" content="website">
<meta property="og:url" content="${cleanUrl(lang, page.id)}">
<meta property="og:image" content="${SITE}/img/card.jpg">
<meta name="twitter:card" content="summary_large_image">
<link rel="canonical" href="${cleanUrl(lang, page.id)}">
${alternates}
${head(rel)}
</head>
<body>
<a class="skip" href="#main">${t('c.skip')}</a>
<header class="nav">
  <div class="wrap">
    <a href="./" class="brand" aria-label="Web for Humans, ${esc(t('c.home'))}"><img src="${rel}${icon}" alt="" width="28" height="28"><span>Web for Humans</span></a>
    <div class="menus">
      <nav aria-label="Web for Humans">
        <ul>
${PAGES.filter((p) => p.nav).map((p) => `          <li${p.id === 'index' ? ' class="home"' : ''}><a href="${href(p.id)}"${p.id === page.id ? ' aria-current="page"' : ''}>${t(p.nav)}</a></li>`).join('\n')}
          <li><a href="${KOFI}">${t('c.support')}</a></li>
        </ul>
      </nav>
      <a class="get" href="${href('install')}"${page.id === 'install' ? ' aria-current="page"' : ''}><span class="full">${t('c.get')}</span><span class="mini">${t('c.get_short')}</span></a>
      <nav aria-label="${esc(t('c.langs'))}">
        <ul class="langs">
${LANGS.map((l) => `          <li><a href="${rel}${dir(l)}${file}${!dir(l) && !file && !rel ? './' : ''}" lang="${l}" hreflang="${l}" title="${esc(readJson(`site/i18n/${l}.json`)._name)}"${l === lang ? ' aria-current="true"' : ''}>${l.toUpperCase()}</a></li>`).join('\n')}
        </ul>
      </nav>
    </div>
  </div>
</header>
${body}
<footer>
  <div class="wrap">
    <ul class="foot">
      <li><a href="${href('block')}">${t('c.block')}</a></li>
      <li><a href="${href('resources')}">${t('c.resources')}</a></li>
      <li><a href="${href('method')}">${t('f.method')}</a></li>
      <li><a href="${href('method')}#legal">${t('f.legal')}</a></li>
      <li><a href="${REPO}">${t('f.code')}</a></li>
      <li><a href="${KOFI}">${t('f.kofi')}</a></li>
    </ul>
    <p>${t('f.made')}</p>
    <p>${t('f.claim')}</p>
  </div>
</footer>
</body>
</html>
`;
    mkdirSync(join(root, 'docs', dir(lang)), { recursive: true });
    writeFileSync(join(root, 'docs', dir(lang), page.id === 'index' ? 'index.html' : `${page.id}.html`), out(html));
  }
}

// --- the page shown for an address that does not exist ---------------------------------------------
// One file for the whole site, so it cannot know the visitor's language: it offers all of them.
writeFileSync(join(root, 'docs/404.html'), `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(en['e.title'])}</title>
<meta name="robots" content="noindex">
${head('/')}
</head>
<body>
<div class="hero short">
  <img src="/img/not-all-moments-are-lost.webp" alt="" width="1100" height="1650">
  <div class="wrap" id="main">
    <h1>${esc(en['e.h1'])}</h1>
    <p class="say">${esc(en['e.say'])}</p>
    <div class="actions">
${LANGS.map((l) => `      <a class="button${l === LANGS[0] ? ' lit' : ''}" href="/${dir(l)}" lang="${l}" hreflang="${l}">${esc(readJson(`site/i18n/${l}.json`)['e.back'])}</a>`).join('\n')}
    </div>
  </div>
</div>
</body>
</html>
`);

// --- for search engines -------------------------------------------------------------------------------
writeFileSync(join(root, 'docs/sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${PAGES.flatMap((page) => LANGS.map((lang) => `  <url>
    <loc>${cleanUrl(lang, page.id)}</loc>
${LANGS.map((l) => `    <xhtml:link rel="alternate" hreflang="${l}" href="${cleanUrl(l, page.id)}"/>`).join('\n')}
  </url>`)).join('\n')}
</urlset>
`);
// robots.txt: search engines are welcome, AI crawlers are asked to stay out. A request, not a lock: a crawler may ignore it.
const blocked = crawlers.agents.filter((a) => !crawlers.allow.includes(a));
writeFileSync(join(root, 'docs/robots.txt'), `# Web for Humans asks AI crawlers to stay out.
# Search engines are welcome. These pages are not offered for training AI models or for writing AI answers.
#
# The signals below follow the Content Signals convention (contentsignals.org):
#   search    listing pages in search results
#   ai-input  feeding pages to an AI model so that it can answer a question
#   ai-train  training or fine-tuning AI models

User-agent: *
Content-Signal: search=yes, ai-input=no, ai-train=no
Allow: /

# Known AI crawlers and agents, from the community list at ${crawlers.source}
# (${crawlers.licence} licence), as of ${crawlers.updated}. Left out on purpose: ${crawlers.allow.join(', ')}.
${blocked.map((a) => `User-agent: ${a}`).join('\n')}
Disallow: /

Sitemap: ${SITE}/sitemap.xml
`);

console.log(`site: ${LANGS.length} languages x ${PAGES.length} pages, ${shown.length} accounts published${draft ? ' (DRAFT, includes unchecked)' : ''}, ${sets.map((s) => `${s.list.length} ${s.id}`).join(', ')}, ${blocked.length} AI crawlers asked to stay out, ${resources.entries.length} resources`);
if (missing.length) console.log(`warning: ${missing.length} missing translations (English used instead):\n  ${[...new Set(missing)].join('\n  ')}`);
if (unchecked.length) console.log(`note: ${unchecked.length} accounts are waiting for a human check (set "checked" to a date in data/accounts.json)`);
