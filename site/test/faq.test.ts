import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseFaq, readFaq } from '../src/lib/faq.js';

const word = fc.stringMatching(/^[a-z][a-z0-9]{0,8}$/);
const words = fc.array(word, { minLength: 1, maxLength: 6 }).map(w => w.join(' '));
// Answer blocks, including a fence that holds a line which would read as a question outside it.
const block = fc.oneof(
  words,
  words.map(w => `- ${w}`),
  words.map(w => `### ${w}`),
  words.map(w => '```md\n## ' + w + '\n```'),
  words.map(w => `[${w}](${w}.md)`),
);
const pair = fc.record({ question: words.map(w => `${w}?`), answerMd: fc.array(block, { minLength: 1, maxLength: 4 }).map(b => b.join('\n\n')) });

describe('parseFaq', () => {
  it('returns every question and answer in file order', () => {
    fc.assert(fc.property(words, fc.array(pair, { minLength: 1, maxLength: 8 }), (intro, pairs) => {
      const md = `# FAQ\n\n${intro}\n\n` + pairs.map(p => `## ${p.question}\n\n${p.answerMd}\n`).join('\n');
      expect(parseFaq(md)).toEqual(pairs);
    }));
  });
});

describe('parseFaq, closing hashes', () => {
  it('keeps a hash that ends the question and drops a closing sequence after a space', () => {
    expect(parseFaq('## Does it work with C#\n\nYes.\n\n## Is it free? ##\n\nYes.\n').map(e => e.question)).toEqual(['Does it work with C#', 'Is it free?']);
  });
});

describe('readFaq', () => {
  it('fails naming the file when it is missing or has no question', () => {
    expect(() => readFaq(undefined)).toThrow('docs/faq.md');
    expect(() => readFaq('# FAQ\n\nNothing yet.')).toThrow('docs/faq.md');
  });

  it('reads the repository FAQ', () => {
    const faq = readFaq(readFileSync(join(import.meta.dirname, '..', '..', 'docs', 'faq.md'), 'utf8'));
    expect(faq.length).toBeGreaterThan(0);
    for (const { question, answerMd } of faq) { expect(question).toMatch(/\?$/); expect(answerMd).not.toBe(''); }
  });
});
