// What both AI summary files are built from: the same docs collection the pages render, read in the same build,
// with links rewritten as on the pages.
import { getCollection } from 'astro:content';
import { repoLinkEnv } from '../plugins/remark-repo-links.js';
import { pkg } from './landing-facts.js';
import { rewriteMarkdown } from './links.js';
import type { Page, SiteInfo } from './llms.js';
import { SIDEBAR_ORDER } from './sidebar.js';

// Set in astro.config.mjs: the repository root, which `import.meta.url` cannot give once this module is bundled.
declare const __STENO_ROOT__: string;
const ROOT = __STENO_ROOT__;

// An assistant reads these files away from the site, and the full one joins every page, so a site address such as
// `/cli/` becomes a full URL and an anchor on the same page gets that page's URL in front.
const absolute = (page: string) => (href: string) =>
  href.startsWith('#') ? page + href : href.startsWith('/') && !href.startsWith('//') ? new URL(href, page).href : href;

export async function llmsSource(site: URL): Promise<{ info: SiteInfo; pages: Page[] }> {
  const env = repoLinkEnv(ROOT);
  const entries = await getCollection('docs');
  // Sidebar order first, so the files read like the navigation; any other doc follows by name.
  const rank = (id: string) => { const i = SIDEBAR_ORDER.indexOf(id.replace(/^docs\//, '')); return i < 0 ? SIDEBAR_ORDER.length : i; };
  entries.sort((a, b) => rank(a.id) - rank(b.id) || a.id.localeCompare(b.id));
  const pages = entries.map(e => {
    const url = new URL(`/${e.id}/`, site).href;
    return { title: e.data.title, url, description: e.data.description ?? '', markdown: rewriteMarkdown(e.body ?? '', `${e.id}.md`, env, absolute(url)) };
  });
  return { info: { title: 'steno', description: pkg.description, url: site.href }, pages };
}
