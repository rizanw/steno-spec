import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { llmsFull, llmsShort, type Page } from '../src/lib/llms.js';

const text = fc.string({ minLength: 1, maxLength: 40 }).filter(s => s.trim() !== '');
const page = fc.record({
  title: text,
  url: fc.stringMatching(/^[a-z][a-z0-9-]{0,12}$/).map(s => `https://example.com/${s}/`),
  description: text,
  markdown: text,
});
const site = { title: 'steno', description: 'Spec-driven development.', url: 'https://example.com/' };

describe('llmsShort', () => {
  it('has exactly one line per page, carrying its title, address and description', () => {
    fc.assert(fc.property(fc.array(page, { maxLength: 8 }), (pages: Page[]) => {
      const entries = llmsShort(site, pages).split('\n').filter(l => l.startsWith('- ['));
      expect(entries).toHaveLength(pages.length);
      pages.forEach((p, i) => {
        const m = /^- \[((?:[^\]\\]|\\.)*)\]\((\S+)\): (.*)$/.exec(entries[i]);
        expect(m).not.toBeNull();
        expect(m![1].replace(/\\(.)/g, '$1')).toBe(p.title.replace(/\s+/g, ' ').trim());
        expect(m![2]).toBe(p.url);
        expect(m![3]).toBe(p.description.replace(/\s+/g, ' ').trim());
      });
    }));
  });

  it('starts with the site title and description', () => {
    expect(llmsShort(site, []).split('\n').slice(0, 3)).toEqual(['# steno', '', '> Spec-driven development.']);
  });
});

describe('llmsFull', () => {
  it('holds every page text under its title and address, in the order given', () => {
    const pages = [
      { title: 'CLI', url: 'https://example.com/cli/', description: 'd', markdown: 'Run `steno next`.' },
      { title: 'FAQ', url: 'https://example.com/faq/', description: 'd', markdown: '## Why?\n\nBecause.' },
    ];
    const out = llmsFull(pages);
    expect(out).toContain('# CLI\n\nSource: https://example.com/cli/\n\nRun `steno next`.');
    expect(out).toContain('# FAQ\n\nSource: https://example.com/faq/\n\n## Why?\n\nBecause.');
    expect(out.indexOf('Run `steno next`.')).toBeLessThan(out.indexOf('## Why?'));
  });
});
