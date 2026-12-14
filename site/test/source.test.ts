import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pageNext, readSource } from '../src/lib/source.js';
import { MOVED_DOCS } from '../src/lib/sidebar.js';

const word = fc.stringMatching(/^[a-z][a-z0-9]{0,8}$/);
const words = fc.array(word, { minLength: 1, maxLength: 8 }).map(w => w.join(' '));

// Blocks a description must skip over: they sit between the title and the first prose paragraph.
const skipped = fc.oneof(
  words.map(w => `## ${w}`),
  words.map(w => `### ${w}`),
  fc.tuple(words, words).map(([a, b]) => `| ${a} | ${b} |\n|---|---|\n| ${b} | ${a} |`),
  fc.array(words, { minLength: 1, maxLength: 3 }).map(ws => ws.map(w => `- ${w}`).join('\n')),
  fc.array(words, { minLength: 1, maxLength: 3 }).map(ws => ws.map((w, i) => `${i + 1}. ${w}`).join('\n')),
  // A fence may hold blank lines and lines that would read as a title or prose outside it.
  fc.tuple(words, words).map(([a, b]) => '```bash\n# ' + a + '\n\n' + b + '\n```'),
  words.map(w => `**${w}**`),
  words.map(w => `> ${w}`),
);

// Prose with inline Markdown; `plain` is the same paragraph as a reader sees it.
const inline = fc.oneof(
  word.map(w => ({ md: w, plain: w })),
  word.map(w => ({ md: '`' + w + '`', plain: w })),
  word.map(w => ({ md: `**${w}**`, plain: w })),
  word.map(w => ({ md: `*${w}*`, plain: w })),
  word.map(w => ({ md: `[${w}](${w}.md)`, plain: w })),
);
const prose = fc.array(fc.array(inline, { minLength: 1, maxLength: 6 }), { minLength: 1, maxLength: 3 })
  .map(ls => ({ md: ls.map(l => l.map(p => p.md).join(' ')).join('\n'), plain: ls.flat().map(p => p.plain).join(' ') }))
  // A paragraph that is one bold run is a label the description skips, so it is not prose here.
  .filter(p => !/^\*\*[^*]+\*\*$/.test(p.md));

describe('readSource', () => {
  it('takes the title from the first heading and the description from the first prose paragraph', () => {
    fc.assert(fc.property(words, fc.array(skipped, { maxLength: 4 }), prose, fc.array(fc.oneof(skipped, prose.map(p => p.md)), { maxLength: 3 }),
      (title, before, para, after) => {
        const md = [`# ${title}`, ...before, para.md, ...after].join('\n\n') + '\n';
        const got = readSource(md, 'doc.md');
        expect(got.title).toBe(title);
        expect(got.description).toBe(para.plain);
        expect(got.body).not.toContain(`# ${title}\n`);
        expect(got.body).toBe([...before, para.md, ...after].join('\n\n') + '\n');
      }));
  });

  it('keeps a hash that ends the title and drops a closing sequence after a space', () => {
    expect(readSource('# Using steno from C#\n\nThe description.\n', 'doc.md').title).toBe('Using steno from C#');
    expect(readSource('# Real title ##\n\nThe description.\n', 'doc.md').title).toBe('Real title');
  });

  it('ignores a heading inside a code fence before the title', () => {
    const got = readSource('```\n# not the title\n```\n\n# Real title\n\nThe description.\n', 'doc.md');
    expect(got).toMatchObject({ title: 'Real title', description: 'The description.' });
  });

  it('fails naming the file when there is no first heading', () => {
    expect(() => readSource('Just a paragraph.\n\n## Section\n', 'docs/none.md')).toThrow(/docs\/none\.md.*heading/);
  });

  it('fails naming the file when no prose paragraph follows the heading', () => {
    expect(() => readSource('# Title\n\n## Section\n\n- a list\n\n**Bold label**\n\n```\ncode\n```\n', 'docs/bare.md')).toThrow(/docs\/bare\.md.*paragraph/);
  });

  it('fails naming the file when the description ends by introducing a list', () => {
    expect(() => readSource('# Title\n\nThere are three kinds:\n\n- a\n- b\n', 'docs/colon.md')).toThrow(/docs\/colon\.md.*":"/);
    expect(readSource('# Title\n\nThere are three kinds.\n\nThey are:\n\n- a\n', 'doc.md').description).toBe('There are three kinds.');
  });

  it('reads every doc the site builds a page from', () => {
    const dir = join(import.meta.dirname, '..', '..', 'docs');
    for (const f of readdirSync(dir).filter(f => f.endsWith('.md') && !MOVED_DOCS.includes(f))) {
      const got = readSource(readFileSync(join(dir, f), 'utf8'), f);
      expect(got.title.length, f).toBeGreaterThan(0);
      expect(got.description.length, f).toBeGreaterThan(20);
    }
  });
});

describe('pageNext', () => {
  const order = ['installation', 'setup', 'quickstart', 'agents'];

  it('drops a Next section that only links the following page, and keeps the button', () => {
    const body = 'Intro.\n\n## Check it\n\nRun it.\n\n## Next\n\n[Set up your project](setup.md): add the skills.\n';
    expect(pageNext(body, 'installation', order)).toEqual({ body: 'Intro.\n\n## Check it\n\nRun it.\n', nextButton: true });
  });

  it('keeps a Next section with more in it, and hides the button', () => {
    const body = 'Intro.\n\n## Next\n\n- [Tutorial](../examples/TUTORIAL.md)\n- [Concepts](concepts.md)\n';
    expect(pageNext(body, 'quickstart', order)).toEqual({ body, nextButton: false });
  });

  it('keeps a Next section that links a page other than the following one', () => {
    const body = 'Intro.\n\n## Next\n\n[Concepts](concepts.md)\n';
    expect(pageNext(body, 'setup', order)).toEqual({ body, nextButton: false });
  });

  it('ends the section at the next heading and ignores one inside code', () => {
    const body = '```md\n## Next\n```\n\n## Next\n\n[Setup](setup.md)\n\n## After\n\nMore.\n';
    expect(pageNext(body, 'installation', order)).toEqual({ body: '```md\n## Next\n```\n\n## After\n\nMore.\n', nextButton: true });
    expect(pageNext('No section.\n', 'installation', order)).toEqual({ body: 'No section.\n', nextButton: true });
  });
});
