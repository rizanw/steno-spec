import { defineCollection } from 'astro:content';
import { docsSchema } from '@astrojs/starlight/schema';
import { fileURLToPath } from 'node:url';
import { docsLoader } from './loaders/docs.js';
import { MOVED_DOCS } from './lib/sidebar.js';

export const collections = {
  docs: defineCollection({
    loader: docsLoader({ dir: fileURLToPath(new URL('../../docs/', import.meta.url)), exclude: MOVED_DOCS }),
    schema: docsSchema(),
  }),
};
