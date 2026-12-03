// What both AI summary files are built from: the same docs collection the pages render and the same FAQ the
// landing page shows, read in the same build, with links rewritten as on the pages.
import { getCollection } from 'astro:content';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoLinkEnv } from '../plugins/remark-repo-links.js';
import { readFaq } from './faq.js';
import { pkg } from './landing-facts.js';
import { rewriteMarkdown } from './links.js';
import type { Page, SiteInfo } from './llms.js';
import { SIDEBAR_ORDER } from './sidebar.js';

// Set in astro.config.mjs: the repository root, which `import.meta.url` cannot give once this module is bundled.
declare const __STENO_ROOT__: string;
const ROOT = __STENO_ROOT__;

// Site addresses such as `/cli/` become full URLs, since an assistant reads the file away from the site.
const absolute = (md: string, site: URL) => md.replace(/\]\((\/[^)\s]*)/g, (_, p: string) => `](${new URL(p, site).href}`);

export async function llmsSource(site: URL): Promise<{ info: SiteInfo; pages: Page[]; faq: { question: string; answerMd: string }[] }> {
  const env = repoLinkEnv(ROOT);
  const entries = await getCollection('docs');
  // Sidebar order first, so the files read like the navigation; any other doc follows by name.
  const rank = (id: string) => { const i = SIDEBAR_ORDER.indexOf(id); return i < 0 ? SIDEBAR_ORDER.length : i; };
  entries.sort((a, b) => rank(a.id) - rank(b.id) || a.id.localeCompare(b.id));
  const pages = entries.map(e => ({
    title: e.data.title,
    url: new URL(`/${e.id}/`, site).href,
    description: e.data.description ?? '',
    markdown: absolute(rewriteMarkdown(e.body ?? '', `docs/${e.id}.md`, env), site),
  }));
  const faq = readFaq(readFileSync(join(ROOT, 'docs', 'faq.md'), 'utf8'))
    .map(f => ({ question: f.question, answerMd: absolute(rewriteMarkdown(f.answerMd, 'docs/faq.md', env), site) }));
  return { info: { title: 'steno', description: pkg.description, url: site.href }, pages, faq };
}
