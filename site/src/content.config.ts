import { defineCollection } from 'astro:content';
import { docsSchema } from '@astrojs/starlight/schema';
import { fileURLToPath } from 'node:url';
import { docsLoader } from './loaders/docs.js';

// `faq.md` becomes a section of the landing page, not a doc page.
export const collections = {
  docs: defineCollection({
    loader: docsLoader({ dir: fileURLToPath(new URL('../../docs/', import.meta.url)), exclude: ['faq.md'] }),
    schema: docsSchema(),
  }),
};
