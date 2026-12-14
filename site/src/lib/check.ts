// Checks a finished build in `site/dist` for what must never go live: links to pages that were not built, pages a
// search engine cannot describe or whose structured data is broken or stale, an address published earlier that no longer exists, and pages that dropped a fact
// the sources hold. It only reads files; the build runs before it.
//
// `scripts/check.mjs` loads this file with Node's own type stripping, so it imports nothing but Node built-ins.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, posix, sep } from 'node:path';

export interface Problem { target: string; cause: string }
export interface SidebarPage { file: string; url: string; title: string }
/** What the sources say the site must show, read by the same parsers the build uses. */
export interface SiteFacts {
  sidebar: SidebarPage[]; install: string; init: string; packageName: string; repo: string;
  /** The agents the landing page names, and how many more of the docs table it counts instead of naming. */
  agents: string[]; moreAgents: number; stages: string[]; faqQuestions: string[];
  /** The IndexNow key file's site path and the key it must hold; the publish workflow sends this key. */
  indexNow: { path: string; key: string };
}

interface Built {
  url: string; text: string; hrefs: string[]; ids: Set<string>; title: string; meta: Map<string, string>; canonical: string; redirect?: string;
  /** Every structured data item on the page, `@graph` members one by one; a block that is not JSON is listed in `badJsonLd`. */
  jsonLd: Record<string, unknown>[]; badJsonLd: number;
}

const SCHEME = /^([a-z][a-z0-9+.-]*:|\/\/)/i;
const NOT_FOUND = '/404.html';

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) =>
  e[0] !== '#' ? ENTITIES[e.toLowerCase()] ?? m : String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))));
const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

function attrs(tag: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of tag.matchAll(/([^\s=<>/"']+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) out.set(m[1].toLowerCase(), decode(m[2] ?? m[3] ?? m[4]));
  return out;
}

/** Every file under `dir`, as site paths such as `cli/index.html`. */
function files(dir: string, base = ''): string[] {
  return readdirSync(join(dir, base), { withFileTypes: true }).flatMap(d =>
    d.isDirectory() ? files(dir, posix.join(base, d.name)) : [posix.join(base, d.name)]);
}

/** The address a built file is served at: `cli/index.html` is `/cli/`, `404.html` stays `/404.html`. */
const urlOf = (file: string) => '/' + file.replace(/(^|\/)index\.html$/, '$1');

/** The structured data blocks in a page, read before scripts are stripped. */
function jsonLd(raw: string): { items: Record<string, unknown>[]; bad: number } {
  const items: Record<string, unknown>[] = [];
  let bad = 0;
  for (const m of raw.matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const data = JSON.parse(m[1]) as Record<string, unknown>;
      items.push(...(Array.isArray(data['@graph']) ? data['@graph'] as Record<string, unknown>[] : [data]));
    } catch { bad++; }
  }
  return { items, bad };
}

function parse(url: string, raw: string): Built {
  const ld = jsonLd(raw);
  // Script and style bodies can hold markup in strings; it is not part of the page.
  const html = raw.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
  const tags = [...html.matchAll(/<([a-z][a-z0-9-]*)\b[^>]*>/gi)].map(m => ({ name: m[1].toLowerCase(), attrs: attrs(m[0]) }));
  const meta = new Map<string, string>();
  for (const t of tags) {
    const key = t.name === 'meta' ? t.attrs.get('name') ?? t.attrs.get('property') : undefined;
    if (key && !meta.has(key)) meta.set(key, squash(t.attrs.get('content') ?? ''));
  }
  const canonical = tags.find(t => t.name === 'link' && t.attrs.get('rel')?.split(/\s+/).includes('canonical'))?.attrs.get('href') ?? '';
  const title = squash(decode(/<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? ''));
  const body = /<body\b[^>]*>([\s\S]*)<\/body>/i.exec(html)?.[1] ?? html;
  const text = squash(decode(body.replace(/<[^>]*>/g, ' ')));
  const hrefs = tags.map(t => t.attrs.get('href')).filter((h): h is string => h !== undefined);
  // What a `#fragment` can land on: any element's id, or the name of an `<a>`.
  const ids = new Set(tags.flatMap(t => [t.attrs.get('id'), t.name === 'a' ? t.attrs.get('name') : undefined]).filter((v): v is string => v !== undefined));
  // A page that only sends the visitor on, such as `/docs/`, carries `<meta http-equiv="refresh" content="0;url=…">`.
  const refresh = tags.find(t => t.name === 'meta' && t.attrs.get('http-equiv')?.toLowerCase() === 'refresh')?.attrs.get('content');
  const redirect = refresh === undefined ? undefined : /url\s*=\s*['"]?([^'"\s]+)/i.exec(refresh)?.[1];
  return { url, text, hrefs, ids, title, meta, canonical: canonical.trim(), redirect, jsonLd: ld.items, badJsonLd: ld.bad };
}

/**
 * The built file an address on the site serves, or undefined when there is none. `from` is the page the link sits on,
 * for relative links. A link to another site, or to an anchor on the same page, is not looked up and gives null.
 */
export function resolveAddress(distDir: string, href: string, from = '/'): string | undefined | null {
  if (SCHEME.test(href)) return null;
  const path = href.replace(/[?#].*$/, '');
  if (path === '') return null;
  let decoded: string;
  try { decoded = decodeURI(path); } catch { return undefined; }
  const abs = decoded.startsWith('/') ? posix.normalize(decoded) : posix.join(from.endsWith('/') ? from : posix.dirname(from), decoded);
  if (!abs.startsWith('/') || abs.split('/').includes('..')) return undefined;
  const rel = abs.slice(1);
  const candidates = abs.endsWith('/') ? [rel + 'index.html'] : [rel, rel + '/index.html', rel + '.html'];
  return candidates.find(c => { const p = join(distDir, ...c.split('/')); return existsSync(p) && statSync(p).isFile(); });
}

/**
 * The heading or element a link's `#fragment` names, or undefined when it names none. An empty fragment and `#top`
 * scroll to the top of any page, so they name none.
 */
export function fragmentOf(href: string): string | undefined {
  const at = href.indexOf('#');
  if (at < 0) return undefined;
  let frag = href.slice(at + 1);
  try { frag = decodeURIComponent(frag); } catch { /* checked as written */ }
  return frag === '' || frag.toLowerCase() === 'top' ? undefined : frag;
}

/** The path part of a published address, which may be written in full (`https://site/cli/`) or as `/cli/`. */
const pathOf = (address: string) => { try { return new URL(address, 'https://site.invalid/').pathname; } catch { return address; } };

function read(distDir: string, file: string): string | undefined {
  const p = join(distDir, ...file.split('/'));
  return existsSync(p) ? readFileSync(p, 'utf8') : undefined;
}

/** Every problem in the build at `distDir`; an empty list means it may go live. */
export function checkSite(distDir: string, launchUrls: string[], expect: SiteFacts): Problem[] {
  const problems: Problem[] = [];
  const fail = (target: string, cause: string) => problems.push({ target, cause });
  if (!existsSync(distDir)) return [{ target: distDir.split(sep).join('/'), cause: 'no build output; run the build first' }];

  const all = files(distDir);
  const byFile = new Map(all.filter(f => f.endsWith('.html')).sort().map(f => [f, parse(urlOf(f), readFileSync(join(distDir, ...f.split('/')), 'utf8'))]));
  const pages = [...byFile.values()];
  const byUrl = new Map(pages.map(p => [p.url, p]));

  for (const page of pages) {
    for (const href of new Set(page.hrefs)) {
      const file = resolveAddress(distDir, href, page.url);
      if (file === undefined) { fail(page.url, `links to ${href}, which the build has no file for`); continue; }
      // A renamed heading leaves the link working but landing at the top of the page, so the fragment is checked too.
      const frag = fragmentOf(href);
      const target = file === null ? (href.startsWith('#') ? page : undefined) : byFile.get(file);
      if (frag !== undefined && target && !target.ids.has(frag)) fail(page.url, `links to ${href}, but ${target.url} has no element with the id "${frag}"`);
    }
    // A redirect is never shown or shared, so it needs no link preview, only a target that was built.
    if (page.redirect !== undefined) {
      if (resolveAddress(distDir, page.redirect, page.url) === undefined) fail(page.url, `redirects to ${page.redirect}, which the build has no file for`);
      continue;
    }
    for (const og of ['og:title', 'og:url', 'og:image']) if (!page.meta.get(og)) fail(page.url, `no ${og} tag`);
  }

  // A page that shares its title or description with another is one a search result cannot tell apart.
  // Search engines skip the not-found page and follow a redirect to its target, so neither is held to these rules.
  const indexed = pages.filter(p => p.url !== NOT_FOUND && p.redirect === undefined);
  const seen = { title: new Map<string, string>(), description: new Map<string, string>() };
  for (const page of indexed) {
    const values = { title: page.title, description: page.meta.get('description') ?? '' };
    for (const key of ['title', 'description'] as const) {
      const v = values[key];
      if (!v) { fail(page.url, `no ${key}`); continue; }
      const other = seen[key].get(v);
      if (other) fail(page.url, `same ${key} as ${other}: "${v}"`);
      else seen[key].set(v, page.url);
    }
    if (!page.canonical) fail(page.url, 'no canonical link');
    if (page.badJsonLd) fail(page.url, 'has structured data that is not valid JSON');
  }

  for (const address of launchUrls) {
    if (resolveAddress(distDir, pathOf(address)) === undefined) fail(address, 'published at launch but no longer built; keep the page at this address');
  }

  checkContent(distDir, byUrl, indexed, expect, fail);
  return problems;
}

const ofType = (page: Built, type: string) => page.jsonLd.filter(i => i['@type'] === type);
const links = (page: Built, href: string) => page.hrefs.some(h => h === href || h.replace(/#.*$/, '') === href);

/** What the pages must say, taken from the sources: a page that lost a command, an agent or a link fails here. */
function checkContent(distDir: string, byUrl: Map<string, Built>, indexed: Built[], expect: SiteFacts, fail: (target: string, cause: string) => void) {
  const sidebar = expect.sidebar;
  for (const doc of sidebar) {
    const page = byUrl.get(doc.url);
    if (!page) { fail(doc.url, `no page built from ${doc.file}`); continue; }
    for (const other of sidebar) if (!links(page, other.url)) fail(doc.url, `no link to ${other.url} in the navigation`);
    if (!ofType(page, 'TechArticle').some(a => a.headline === doc.title)) fail(doc.url, `no TechArticle structured data headed "${doc.title}"`);
    if (!ofType(page, 'BreadcrumbList').length) fail(doc.url, 'no BreadcrumbList structured data');
  }

  const home = byUrl.get('/');
  if (!home) fail('/', 'no landing page');
  else {
    const said = [['install command', expect.install], ['setup command', expect.init], ...expect.stages.map(s => ['stage', s]), ...expect.agents.map(a => ['agent', a]), ...(expect.moreAgents > 0 ? [['agent count', `and ${expect.moreAgents} more`]] : [])];
    for (const [what, value] of said) if (!home.text.includes(squash(value))) fail('/', `does not show the ${what} "${value}"`);
    const npm = `https://www.npmjs.com/package/${expect.packageName}`;
    for (const href of [...sidebar.map(d => d.url), expect.repo, npm]) if (!links(home, href)) fail('/', `no link to ${href}`);
    if (!ofType(home, 'SoftwareApplication').some(a => a.name === expect.packageName)) fail('/', `no SoftwareApplication structured data named "${expect.packageName}"`);
    // Assistants quote these answers, so the questions must be the ones docs/faq.md asks today.
    const asked = ofType(home, 'FAQPage').flatMap(f => (f.mainEntity as { name?: string }[] | undefined ?? []).map(q => q.name));
    if (asked.join('\n') !== expect.faqQuestions.join('\n')) fail('/', `FAQPage structured data asks ${JSON.stringify(asked)}, not the questions of docs/faq.md`);
  }

  const notFound = byUrl.get(NOT_FOUND);
  if (!notFound) fail(NOT_FOUND, 'no not-found page');
  else for (const href of ['/', ...sidebar.map(d => d.url)]) if (!links(notFound, href)) fail(NOT_FOUND, `no link to ${href}`);

  const robots = read(distDir, 'robots.txt');
  if (robots === undefined) fail('/robots.txt', 'missing');
  else if (!/^sitemap:\s*\S*\/sitemap-index\.xml\s*$/im.test(robots)) fail('/robots.txt', 'does not name the sitemap /sitemap-index.xml');
  const index = read(distDir, 'sitemap-index.xml');
  if (index === undefined) fail('/sitemap-index.xml', 'missing');
  else {
    const locs = (xml: string) => [...xml.matchAll(/<loc>\s*([^<]*?)\s*<\/loc>/g)].map(m => decode(m[1]));
    const listed = new Set(locs(index).flatMap(map => { const xml = read(distDir, pathOf(map).slice(1)); return xml === undefined ? [] : locs(xml).map(pathOf); }));
    for (const page of indexed) if (!listed.has(page.url)) fail('/sitemap-index.xml', `does not list ${page.url}`);
  }

  // A submission whose key the site does not serve is refused, so the pages would not be crawled any sooner.
  const keyFile = read(distDir, expect.indexNow.path.slice(1));
  if (keyFile === undefined) fail(expect.indexNow.path, 'missing; IndexNow refuses a key the site does not serve');
  else if (keyFile.trim() !== expect.indexNow.key) fail(expect.indexNow.path, 'does not hold the IndexNow key');

  const short = read(distDir, 'llms.txt');
  if (short === undefined) fail('/llms.txt', 'missing');
  else {
    const urls = new Set([...short.matchAll(/\]\(([^)\s]+)\)/g)].map(m => pathOf(m[1])));
    for (const doc of sidebar) if (!urls.has(doc.url)) fail('/llms.txt', `does not list ${doc.url}`);
  }
  const full = read(distDir, 'llms-full.txt');
  if (full === undefined) fail('/llms-full.txt', 'missing');
  else {
    const headings = new Set(full.split(/\r?\n/).map(l => /^#{1,2} (.*)$/.exec(l)?.[1]).filter(Boolean).map(h => squash(h!)));
    for (const doc of sidebar) if (!headings.has(squash(doc.title))) fail('/llms-full.txt', `does not hold the page "${doc.title}"`);
    for (const q of expect.faqQuestions) if (!headings.has(squash(q))) fail('/llms-full.txt', `does not hold the question "${q}"`);
  }
}
