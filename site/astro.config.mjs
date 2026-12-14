// @ts-check
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import sitemap from '@astrojs/sitemap';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DOCS_HOME, SIDEBAR_GROUPS, SIDEBAR_ORDER, unlisted } from './src/lib/sidebar.ts';
import remarkRepoLinks from './src/plugins/remark-repo-links.ts';
import remarkMermaid from './src/plugins/remark-mermaid.ts';
import { docFileOf, lastModified } from './src/lib/modified.ts';

export const SITE = 'https://steno.rzndwb.xyz';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DOCS = fileURLToPath(new URL('../docs/', import.meta.url));


for (const file of unlisted(readdirSync(DOCS), SIDEBAR_ORDER)) {
  throw new Error(`docs/${file} is not in SIDEBAR_ORDER in site/src/lib/sidebar.ts; add it so the page appears in the navigation`);
}

export default defineConfig({
  site: SITE,
  trailingSlash: 'ignore',
  redirects: { '/docs': DOCS_HOME },
  markdown: { remarkPlugins: [[remarkRepoLinks, { root: ROOT }], remarkMermaid] },
  // Pages are bundled before they render, so `import.meta.url` there no longer points into `site/src`; code that
  // reads the repository takes its root from here.
  vite: { define: { __STENO_ROOT__: JSON.stringify(ROOT) } },
  integrations: [
    starlight({
      title: 'steno',
      disable404Route: true,
      customCss: ['./src/styles/theme.css', './src/styles/prose.css', './src/styles/sidebar.css', './src/styles/pagination.css'],
      logo: { src: '../assets/steno.svg' },
      components: { Head: './src/components/Head.astro', Hero: './src/components/landing/Hero.astro', SocialIcons: './src/components/SocialIcons.astro' },
      social: [{ icon: 'github', label: 'GitHub', href: 'https://github.com/rizanw/steno-spec' }],
      sidebar: SIDEBAR_GROUPS.map(g => ({ label: g.label, items: g.docs.map(name => ({ slug: `docs/${name}` })) })),
    }),
    // Listed here so the not-found page can be left out; Starlight then skips adding its own sitemap.
    // A doc page carries the date of its doc's last commit, the same date its structured data gives. The landing page
    // is built from several files and the package version, so it gets no date rather than a wrong one.
    sitemap({
      filter: page => !new URL(page).pathname.startsWith('/404'),
      serialize(item) {
        const file = docFileOf(new URL(item.url).pathname);
        const date = file && lastModified(ROOT, file);
        return date ? { ...item, lastmod: date } : item;
      },
    }),
  ],
});
