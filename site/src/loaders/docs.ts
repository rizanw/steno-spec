import type { Loader } from 'astro/loaders';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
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
          const { title, description, body } = readSource(md, `docs/${file}`);
          const id = file.slice(0, -3);
          const data = await parseData({ id, data: { title, description } });
          // The file URL tells the Markdown plugins which doc they are rendering, for resolving its relative links.
          store.set({ id, data, body, digest: generateDigest(md), rendered: await renderMarkdown(body, { fileURL: pathToFileURL(path) }) });
        }
      };
      await sync();
      watcher?.add(root);
      watcher?.on('change', changed => { if (resolve(changed).startsWith(root)) void sync(); });
    },
  };
}
