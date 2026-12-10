import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, posix } from 'node:path';
import { githubRef, REPO, rewriteLink, rewriteMarkdown, type LinkEnv } from '../src/lib/links.js';

const PAGES = new Map([
  ['docs/cli.md', '/cli/'], ['docs/concepts.md', '/concepts/'], ['docs/agents.md', '/agents/'],
  ['docs/faq.md', '/#faq'],
]);
const FILES = new Set(['packages/vscode/README.md', 'CONTRIBUTING.md', 'packages/core/src/agents.ts', 'packages/core']);
const DIRS = new Set(['packages/core']);
const env = (ref = 'main'): LinkEnv => ({ pages: PAGES, ref, exists: p => FILES.has(p), isDir: p => DIRS.has(p) });

const segment = fc.stringMatching(/^[a-z][a-z0-9-]{0,7}$/);
const anchor = fc.option(segment.map(s => `#${s}`), { nil: '' }).map(a => a ?? '');
// Any repository path: a page source, an existing file, or one that is not there.
const repoPath = fc.oneof(
  fc.constantFrom(...PAGES.keys()),
  fc.constantFrom(...FILES),
  fc.array(segment, { minLength: 1, maxLength: 3 }).map(s => s.join('/') + '.md'),
);
const docFile = fc.oneof(fc.constant('docs/cli.md'), fc.constant('docs/faq.md'), fc.constant('README.md'), segment.map(s => `docs/${s}/x.md`));

describe('rewriteLink', () => {
  it('points a repository link at its page when it has one, at GitHub when the file exists, and reports it missing otherwise', () => {
    fc.assert(fc.property(docFile, repoPath, anchor, (from, target, hash) => {
      const href = (posix.relative(posix.dirname(from), target) || posix.basename(target)) + hash;
      const got = rewriteLink(href, from, env());
      if (PAGES.has(target)) expect(got).toEqual({ kind: 'page', href: hash ? PAGES.get(target)!.replace(/#.*$/, '') + hash : PAGES.get(target) });
      else if (FILES.has(target)) expect(got).toEqual({ kind: 'github', href: `${REPO}/${DIRS.has(target) ? 'tree' : 'blob'}/main/${target}${hash}` });
      else expect(got).toEqual({ kind: 'missing', path: target });
    }));
  });

  it('leaves absolute URLs and bare anchors unchanged', () => {
    fc.assert(fc.property(fc.oneof(fc.webUrl(), segment.map(s => `#${s}`), segment.map(s => `mailto:${s}@example.com`)), href => {
      expect(rewriteLink(href, 'docs/cli.md', env())).toEqual({ kind: 'external' });
    }));
  });

  it('replaces the fragment of a page address that already has one', () => {
    expect(rewriteLink('faq.md', 'docs/cli.md', env())).toEqual({ kind: 'page', href: '/#faq' });
    expect(rewriteLink('faq.md#install', 'docs/cli.md', env())).toEqual({ kind: 'page', href: '/#install' });
  });

  it('reads a leading slash as the repository root and reports a path above it as missing', () => {
    expect(rewriteLink('/CONTRIBUTING.md', 'docs/cli.md', env())).toEqual({ kind: 'github', href: `${REPO}/blob/main/CONTRIBUTING.md` });
    expect(rewriteLink('../../outside.md', 'docs/cli.md', env())).toMatchObject({ kind: 'missing' });
  });

  it('links the repository root and a folder under tree/, as GitHub serves them', () => {
    expect(rewriteLink('../', 'docs/cli.md', env())).toEqual({ kind: 'github', href: `${REPO}/tree/main` });
    expect(rewriteLink('../packages/core/', 'docs/cli.md', env())).toEqual({ kind: 'github', href: `${REPO}/tree/main/packages/core` });
  });

  it('links GitHub at the ref STENO_REF names, else main', () => {
    expect(githubRef({ STENO_REF: 'v0.2.0' })).toBe('v0.2.0');
    expect(githubRef({})).toBe('main');
    expect(rewriteLink('../CONTRIBUTING.md', 'docs/cli.md', env(githubRef({ STENO_REF: 'v0.2.0' }))))
      .toEqual({ kind: 'github', href: `${REPO}/blob/v0.2.0/CONTRIBUTING.md` });
  });
});

describe('rewriteMarkdown', () => {
  it('rewrites links in prose and leaves code, images and external links alone', () => {
    const md = [
      'See [the CLI](cli.md#steno-lsp), [`steno ctx`](concepts.md) and [contributing](../CONTRIBUTING.md "how").',
      '![demo](../assets/demo.gif) [site](https://example.com) [top](#top) `[code](cli.md)`',
      '',
      '```md',
      '[fenced](missing.md)',
      '```',
      '',
      '[ref]: agents.md',
    ].join('\n');
    expect(rewriteMarkdown(md, 'docs/getting-started.md', env())).toBe([
      `See [the CLI](/cli/#steno-lsp), [\`steno ctx\`](/concepts/) and [contributing](${REPO}/blob/main/CONTRIBUTING.md "how").`,
      '![demo](../assets/demo.gif) [site](https://example.com) [top](#top) `[code](cli.md)`',
      '',
      '```md',
      '[fenced](missing.md)',
      '```',
      '',
      '[ref]: /agents/',
    ].join('\n'));
  });

  it('leaves indented code alone but rewrites the indented text of a list item', () => {
    const md = ['Before.', '', '    [indented](missing.md)', '', '- item', '', '    [continued](cli.md)', '', 'After [x](cli.md).'].join('\n');
    expect(rewriteMarkdown(md, 'docs/faq.md', env())).toBe(
      ['Before.', '', '    [indented](missing.md)', '', '- item', '', '    [continued](/cli/)', '', 'After [x](/cli/).'].join('\n'));
  });

  it('passes every link address through finish, the ones left unchanged included, but no address in code', () => {
    const md = '[a](cli.md#x) [b](#here) [c](https://example.com) `[d](#code)`';
    expect(rewriteMarkdown(md, 'docs/faq.md', env(), h => `<${h}>`)).toBe('[a](</cli/#x>) [b](<#here>) [c](<https://example.com>) `[d](#code)`');
  });

  it('fails naming the doc and the href of a link to a file that does not exist', () => {
    expect(() => rewriteMarkdown('[gone](gone.md)', 'docs/cli.md', env())).toThrow(/docs\/cli\.md.*"gone\.md"/);
  });

  it('resolves every link in the repository docs', () => {
    const root = join(import.meta.dirname, '..', '..');
    const pages = new Map(readdirSync(join(root, 'docs')).filter(f => f.endsWith('.md')).map(f => [`docs/${f}`, `/${f.slice(0, -3)}/`]));
    const real: LinkEnv = { pages, ref: 'main', exists: p => existsSync(join(root, p)), isDir: p => statSync(join(root, p)).isDirectory() };
    for (const doc of pages.keys()) expect(() => rewriteMarkdown(readFileSync(join(root, doc), 'utf8'), doc, real)).not.toThrow();
  });
});
