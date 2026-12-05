import type { Loader } from 'astro/loaders';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readSource } from '../lib/source.js';

/**
 * Loads each `docs/*.md` into Starlight's docs collection as it is on disk: the title and description come from
 * the Markdown, so the files keep no frontmatter and read the same on GitHub.
 */
export function docsLoader({ dir, exclude }: { dir: string; exclude: string[] }): Loader {
  const root = resolve(dir);
  return {
    name: 'steno-docs',
    async load({ store, parseData, renderMarkdown, generateDigest, watcher }) {
      const sync = async () => {
        store.clear();
        for (const file of readdirSync(root).filter(f => f.endsWith('.md') && !exclude.includes(f)).sort()) {
          const path = join(root, file);
          const md = readFileSync(path, 'utf8');
          const { title, description, body, hasNext } = readSource(md, `docs/${file}`);
          const id = file.slice(0, -3);
          const data = await parseData({ id, data: { title, description, ...(hasNext && { next: false }) } });
          // The file URL tells the Markdown plugins which doc they are rendering, for resolving its relative links.
          store.set({ id, data, body, digest: generateDigest(md), rendered: await renderMarkdown(body, { fileURL: pathToFileURL(path) }) });
        }
      };
      await sync();
      watcher?.add(root);
      // A doc added or deleted changes the pages as much as an edit does. The separator keeps a sibling folder such
      // as `docs-old/` from counting as inside `docs/`.
      const inDocs = (path: string) => resolve(path).startsWith(root + sep);
      for (const event of ['add', 'change', 'unlink'] as const) watcher?.on(event, path => { if (inDocs(path)) void sync(); });
    },
  };
}
