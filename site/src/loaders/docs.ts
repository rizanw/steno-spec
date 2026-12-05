import type { Loader } from 'astro/loaders';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { SIDEBAR_ORDER } from '../lib/sidebar.js';
import { pageNext, readSource } from '../lib/source.js';

/**
 * Loads each `docs/*.md` into Starlight's docs collection as it is on disk: the title and description come from
 * the Markdown, so the files keep no frontmatter and read the same on GitHub.
 */
export function docsLoader({ dir, exclude }: { dir: string; exclude: string[] }): Loader {
  const root = resolve(dir);
  return {
    name: 'steno-docs',
    async load({ store, parseData, renderMarkdown, generateDigest, watcher, logger }) {
      // Every doc is read before the store changes, so a doc that fails to parse halfway through an edit leaves the
      // pages as they were instead of emptying them.
      const sync = async () => {
        const entries = [];
        for (const file of readdirSync(root).filter(f => f.endsWith('.md') && !exclude.includes(f)).sort()) {
          const path = join(root, file);
          const md = readFileSync(path, 'utf8');
          const { title, description, body } = readSource(md, `docs/${file}`);
          const name = file.slice(0, -3);
          // Starlight serves an entry at its id, so the `docs/` prefix puts every doc page under `/docs/`.
          const id = `docs/${name}`;
          const page = pageNext(body, name, SIDEBAR_ORDER);
          const data = await parseData({ id, data: { title, description, ...(!page.nextButton && { next: false }) } });
          // The file URL tells the Markdown plugins which doc they are rendering, for resolving its relative links.
          // The AI summary files read `body`, which keeps the Next section: they have no button to stand in for it.
          entries.push({ id, data, body, digest: generateDigest(md), rendered: await renderMarkdown(page.body, { fileURL: pathToFileURL(path) }) });
        }
        store.clear();
        for (const entry of entries) store.set(entry);
      };
      await sync();
      watcher?.add(root);
      // Saves in quick succession reload one after another, never interleaved; a failed reload is reported and the
      // dev server keeps the last good pages.
      let queue = Promise.resolve();
      const reload = () => { queue = queue.then(sync).catch(err => logger.error(err instanceof Error ? err.message : String(err))); };
      // A doc added or deleted changes the pages as much as an edit does. The separator keeps a sibling folder such
      // as `docs-old/` from counting as inside `docs/`.
      const inDocs = (path: string) => resolve(path).startsWith(root + sep);
      for (const event of ['add', 'change', 'unlink'] as const) watcher?.on(event, path => { if (inDocs(path)) reload(); });
    },
  };
}
