import { describe, expect, it } from 'vitest';
import { unlisted } from '../src/lib/sidebar.js';

describe('unlisted', () => {
  const order = ['getting-started', 'cli'];

  it('names a doc missing from the sidebar order', () => {
    expect(unlisted(['cli.md', 'getting-started.md', 'recipes.md'], order)).toEqual(['recipes.md']);
  });

  it('passes when every doc but the FAQ is listed', () => {
    expect(unlisted(['cli.md', 'faq.md', 'getting-started.md', 'notes.txt'], order)).toEqual([]);
  });
});
