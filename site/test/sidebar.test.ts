import { describe, expect, it } from 'vitest';
import { unlisted } from '../src/lib/sidebar.js';

describe('unlisted', () => {
  const order = ['getting-started', 'cli'];

  it('names a doc missing from the sidebar order', () => {
    expect(unlisted(['cli.md', 'getting-started.md', 'recipes.md'], order)).toEqual(['recipes.md']);
  });

  it('names the FAQ too, since it has a page of its own', () => {
    expect(unlisted(['cli.md', 'faq.md', 'getting-started.md'], order)).toEqual(['faq.md']);
  });

  it('passes when every doc is listed', () => {
    expect(unlisted(['cli.md', 'getting-started.md', 'notes.txt'], order)).toEqual([]);
  });
});

describe('unlisted, with docs that moved', () => {
  it('leaves out a doc that only points to the pages that replaced it', () => {
    expect(unlisted(['cli.md', 'moved.md', 'old.md'], ['cli'], ['moved.md'])).toEqual(['old.md']);
  });
});
