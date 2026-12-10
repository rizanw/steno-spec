import { describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import remarkRepoLinks from '../src/plugins/remark-repo-links.js';
import { REPO } from '../src/lib/links.js';

function project(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'steno-site-'));
  for (const [path, text] of Object.entries(files)) { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), text); }
  return root;
}

const tree = (...urls: string[]) => ({ type: 'root', children: urls.map(url => ({ type: 'paragraph', children: [{ type: 'link', url, children: [] }] })) });
const urls = (t: ReturnType<typeof tree>) => t.children.map(p => p.children[0].url);

describe('remarkRepoLinks', () => {
  const root = project({ 'docs/cli.md': '# CLI', 'docs/faq.md': '# FAQ', 'CONTRIBUTING.md': '# Contributing' });
  const run = remarkRepoLinks({ root });

  it('rewrites the links of the doc being rendered', () => {
    const t = tree('cli.md#steno-lsp', 'faq.md', '../CONTRIBUTING.md', 'https://example.com', '#top');
    run(t, { path: pathToFileURL(join(root, 'docs', 'cli.md')).href });
    expect(urls(t)).toEqual(['/docs/cli/#steno-lsp', '/docs/faq/', `${REPO}/blob/main/CONTRIBUTING.md`, 'https://example.com', '#top']);
  });

  it('links a folder under tree/ and a moved doc, which has no page, to GitHub', () => {
    const moved = project({ 'docs/cli.md': '# CLI', 'docs/getting-started.md': '# Getting started', 'examples/demo/README.md': '# Demo' });
    const t = tree('getting-started.md', '../examples/demo/');
    remarkRepoLinks({ root: moved })(t, { path: join(moved, 'docs', 'cli.md') });
    expect(urls(t)).toEqual([`${REPO}/blob/main/docs/getting-started.md`, `${REPO}/tree/main/examples/demo`]);
  });

  it('fails naming the doc and the href of a link to a missing file', () => {
    expect(() => run(tree('gone.md'), { path: join(root, 'docs', 'cli.md') })).toThrow(/docs\/cli\.md.*"gone\.md"/);
  });

  it('leaves Markdown from outside the repository alone', () => {
    const t = tree('gone.md');
    run(t, { path: join(tmpdir(), 'elsewhere.md') });
    expect(urls(t)).toEqual(['gone.md']);
  });
});
