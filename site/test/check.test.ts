import { describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { checkSite, type SiteFacts } from '../src/lib/check.js';

const SITE = 'https://example.com';
const facts: SiteFacts = {
  sidebar: [
    { file: 'docs/getting-started.md', url: '/getting-started/', title: 'Getting started' },
    { file: 'docs/cli.md', url: '/cli/', title: 'CLI reference' },
  ],
  install: 'npm install -g steno-spec', init: 'steno init', packageName: 'steno-spec', repo: 'https://github.com/o/r',
  agents: ['Claude Code', 'Cursor'], moreAgents: 0, stages: ['Requirements', 'Design', 'Tasks', 'Execute'], faqQuestions: ["Why isn't it a plugin?"],
  indexNow: { path: '/0123abcd.txt', key: '0123abcd' },
};

const nav = '<a href="/getting-started/">Getting started</a><a href="/cli/#top">CLI reference</a>';
const head = (title: string, description: string | undefined, url: string) => [
  `<title>\n  ${title}\n</title>`, `<link rel="canonical" href="${SITE}${url}"/>`,
  description === undefined ? '' : `<meta name="description" content="${description}"/>`,
  `<meta property="og:title" content="${title}"/>`, `<meta property="og:url" content="${SITE}${url}"/>`,
  `<meta content="${SITE}/og.png" property="og:image">`, '<link rel="stylesheet" href="/_astro/site.css">',
].join('\n');
const ld = (...items: object[]) => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': items })}</script>`;
const article = (title: string) => ld({ '@type': 'TechArticle', headline: title }, { '@type': 'BreadcrumbList', itemListElement: [] });
const landingLd = ld({ '@type': 'SoftwareApplication', name: 'steno-spec' }, { '@type': 'FAQPage', mainEntity: [{ '@type': 'Question', name: "Why isn't it a plugin?" }] });
const html = (headTags: string, body: string) => `<!doctype html><html><head>${headTags}</head><body>${body}<script>const x = '<a href="/gone/">';</script></body></html>`;

/** A build that passes every check; each test breaks one thing in it. */
function good(): Record<string, string> {
  return {
    'index.html': html(head('steno', 'Specs for any agent.', '/') + landingLd, [
      nav, '<pre><code><span>npm</span> <span>install</span> -g steno-spec</code></pre><code>steno init</code>',
      '<h3>Requirements</h3><h3>Design</h3><h3>Tasks</h3><h3>Execute</h3><li>Claude Code</li><li>Cursor</li>',
      '<a href="https://github.com/o/r">GitHub</a><a href="https://www.npmjs.com/package/steno-spec">npm</a><a href="#faq">FAQ</a><section id="faq"></section>',
    ].join('')),
    'getting-started/index.html': html(head('Getting started | steno', 'Walk one feature through.', '/getting-started/') + article('Getting started'), nav + '<a href="../cli/">next</a>'),
    'cli/index.html': html(head('CLI reference | steno', 'Every command.', '/cli/') + article('CLI reference'), nav + '<a href="/llms.txt">llms</a>'),
    '404.html': html(head('Page not found', undefined, '/404/'), '<a href="/">home</a>' + nav),
    '_astro/site.css': 'body{}',
    'robots.txt': `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap-index.xml\n`,
    'sitemap-index.xml': `<sitemapindex><sitemap><loc>${SITE}/sitemap-0.xml</loc></sitemap></sitemapindex>`,
    'sitemap-0.xml': `<urlset>${['/', '/cli/', '/getting-started/'].map(u => `<url><loc>${SITE}${u}</loc></url>`).join('')}</urlset>`,
    'llms.txt': `# steno\n\n## Docs\n\n- [Getting started](${SITE}/getting-started/): Walk.\n- [CLI reference](${SITE}/cli/): Every.\n`,
    '0123abcd.txt': '0123abcd',
    'llms-full.txt': "# Getting started\n\ntext\n\n# CLI reference\n\ntext\n\n# Questions\n\n## Why isn't it a plugin?\n\nBecause.\n",
  };
}

function check(files: Record<string, string | undefined>, launch: string[] = [], expect: SiteFacts = facts) {
  const dir = mkdtempSync(join(tmpdir(), 'steno-site-check-'));
  try {
    for (const [name, body] of Object.entries(files)) {
      if (body === undefined) continue;
      const path = join(dir, ...name.split('/'));
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, body);
    }
    return checkSite(dir, launch, expect);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

const edit = (file: string, from: string | RegExp, to: string) => { const f = good(); f[file] = f[file].replace(from, to); return f; };

describe('checkSite', () => {
  it('passes a complete build, with launch addresses written in full or as paths', () => {
    expect(check(good(), [`${SITE}/cli/`, '/getting-started/', '/', '/llms.txt'])).toEqual([]);
  });

  it('fails when there is no build output', () => {
    expect(checkSite(join(tmpdir(), 'steno-site-check-none'), [], facts)).toEqual([{ target: expect.stringContaining('steno-site-check-none'), cause: expect.stringContaining('run the build') }]);
  });

  it('names the page and the link that points at no built file', () => {
    expect(check(edit('cli/index.html', '/llms.txt', '/llms-short.txt'))).toEqual([{ target: '/cli/', cause: expect.stringContaining('/llms-short.txt') }]);
  });

  it('names a link whose fragment matches no id on the page it points to', () => {
    expect(check(edit('getting-started/index.html', '../cli/', '../cli/#renamed'))).toEqual([{ target: '/getting-started/', cause: expect.stringContaining('/cli/ has no element with the id "renamed"') }]);
    expect(check(edit('index.html', 'id="faq"', 'id="questions"'))).toEqual([{ target: '/', cause: expect.stringContaining('"faq"') }]);
  });

  it('accepts a fragment that names a heading on the target page, and #top on any page', () => {
    const f = edit('getting-started/index.html', '../cli/', '../cli/#steno-ctx');
    f['cli/index.html'] = f['cli/index.html'].replace('<a href="/llms.txt">', '<h2 id="steno-ctx">steno ctx</h2><a href="/llms.txt">');
    expect(check(f)).toEqual([]);
  });

  it('resolves a relative link from the page it sits on', () => {
    expect(check(edit('getting-started/index.html', '../cli/', 'cli/'))).toEqual([{ target: '/getting-started/', cause: expect.stringContaining('cli/') }]);
  });

  it('names a page without a title, description or canonical link', () => {
    expect(check(edit('cli/index.html', /<title>[\s\S]*?<\/title>/, '<title></title>'))).toEqual([{ target: '/cli/', cause: 'no title' }]);
    expect(check(edit('cli/index.html', /<meta name="description"[^>]*>/, ''))).toEqual([{ target: '/cli/', cause: 'no description' }]);
    expect(check(edit('cli/index.html', /<link rel="canonical"[^>]*>/, ''))).toEqual([{ target: '/cli/', cause: 'no canonical link' }]);
  });

  it('lets the not-found page go without a description', () => {
    expect(check(good()).filter(p => p.target === '/404.html')).toEqual([]);
  });

  const redirect = (to: string) => `<!doctype html><title>Redirecting to: ${to}</title><meta http-equiv="refresh" content="0;url=${to}"><meta name="robots" content="noindex"><body><a href="${to}">go</a></body>`;

  it('lets a redirect page go without a description, link preview or sitemap entry', () => {
    expect(check({ ...good(), 'docs/index.html': redirect('/cli/') })).toEqual([]);
  });

  it('names a redirect whose target was not built', () => {
    expect(check({ ...good(), 'docs/index.html': redirect('/gone/') })).toContainEqual({ target: '/docs/', cause: 'redirects to /gone/, which the build has no file for' });
  });

  it('names a page that shares its title or description with another', () => {
    expect(check(edit('cli/index.html', 'CLI reference | steno', 'Getting started | steno')))
      .toEqual([{ target: '/getting-started/', cause: expect.stringMatching(/^same title as \/cli\//) }]);
    expect(check(edit('cli/index.html', 'Every command.', 'Walk one feature through.')))
      .toEqual([{ target: '/getting-started/', cause: expect.stringMatching(/^same description as \/cli\//) }]);
  });

  it('names a launch address the build no longer has', () => {
    expect(check(good(), [`${SITE}/cli/`, `${SITE}/commands/`])).toEqual([{ target: `${SITE}/commands/`, cause: expect.stringContaining('launch') }]);
  });

  it('names a page missing an og tag', () => {
    expect(check(edit('cli/index.html', /<meta content="[^"]*" property="og:image">/, ''))).toEqual([{ target: '/cli/', cause: 'no og:image tag' }]);
  });

  it('names a doc page that was not built or does not link every sidebar page', () => {
    const missing = good();
    delete (missing as Record<string, string | undefined>)['cli/index.html'];
    const sitemapless = { ...missing, 'sitemap-0.xml': missing['sitemap-0.xml'].replace(`<url><loc>${SITE}/cli/</loc></url>`, '') };
    // The landing page, the other doc page and the not-found page still link it, so their links fail too.
    expect(check(sitemapless)).toContainEqual({ target: '/cli/', cause: 'no page built from docs/cli.md' });
    expect(check(edit('getting-started/index.html', /<a href="\/cli\/#top">[^<]*<\/a>/, ''))).toEqual([{ target: '/getting-started/', cause: expect.stringContaining('/cli/') }]);
  });

  it('names a fact the landing page no longer shows', () => {
    expect(check(good(), [], { ...facts, install: 'npm install -g other' })).toEqual([{ target: '/', cause: expect.stringContaining('npm install -g other') }]);
    expect(check(good(), [], { ...facts, init: 'steno init --agent x' })).toEqual([{ target: '/', cause: expect.stringContaining('steno init --agent x') }]);
    expect(check(good(), [], { ...facts, stages: [...facts.stages, 'Ship'] })).toEqual([{ target: '/', cause: expect.stringContaining('Ship') }]);
    expect(check(good(), [], { ...facts, agents: [...facts.agents, 'Zed'] })).toEqual([{ target: '/', cause: expect.stringContaining('Zed') }]);
    expect(check(good(), [], { ...facts, moreAgents: 3 })).toEqual([{ target: '/', cause: expect.stringContaining('and 3 more') }]);
    expect(check(edit('index.html', /<li>Cursor<\/li>/, '<li>Cursor</li><li><a href="/cli/">and 3 more</a></li>'), [], { ...facts, moreAgents: 3 })).toEqual([]);
  });

  it('names a link the landing page lost', () => {
    expect(check(edit('index.html', /<a href="https:\/\/github[^>]*>[^<]*<\/a>/, ''))).toEqual([{ target: '/', cause: 'no link to https://github.com/o/r' }]);
    expect(check(edit('index.html', /<a href="https:\/\/www.npmjs[^>]*>[^<]*<\/a>/, ''))).toEqual([{ target: '/', cause: expect.stringContaining('npmjs.com/package/steno-spec') }]);
  });

  it('names a not-found page that does not lead home', () => {
    expect(check(edit('404.html', '<a href="/">home</a>', ''))).toEqual([{ target: '/404.html', cause: 'no link to /' }]);
  });

  it('names a sitemap that leaves a page out, and robots.txt that does not name it', () => {
    expect(check(edit('sitemap-0.xml', `<url><loc>${SITE}/cli/</loc></url>`, ''))).toEqual([{ target: '/sitemap-index.xml', cause: 'does not list /cli/' }]);
    expect(check(edit('robots.txt', /Sitemap:.*/, ''))).toEqual([{ target: '/robots.txt', cause: expect.stringContaining('sitemap') }]);
  });

  it('names a doc page whose structured data is missing or titled differently', () => {
    expect(check(edit('cli/index.html', '"headline":"CLI reference"', '"headline":"CLI"'))).toEqual([{ target: '/cli/', cause: 'no TechArticle structured data headed "CLI reference"' }]);
    expect(check(edit('cli/index.html', '"BreadcrumbList"', '"ItemList"'))).toEqual([{ target: '/cli/', cause: 'no BreadcrumbList structured data' }]);
  });

  it('names landing page structured data that lost the package or asks other questions than the FAQ', () => {
    expect(check(good(), [], { ...facts, packageName: 'other' })).toContainEqual({ target: '/', cause: 'no SoftwareApplication structured data named "other"' });
    expect(check(good(), [], { ...facts, faqQuestions: [...facts.faqQuestions, 'Why not?'] })).toContainEqual({ target: '/', cause: expect.stringContaining('docs/faq.md') });
  });

  it('names a page whose structured data is not valid JSON', () => {
    expect(check(edit('cli/index.html', '"@graph":', '"@graph"'))).toContainEqual({ target: '/cli/', cause: 'has structured data that is not valid JSON' });
  });

  it('names an IndexNow key file that is missing or holds another key', () => {
    const missing = good();
    delete (missing as Record<string, string | undefined>)['0123abcd.txt'];
    expect(check(missing)).toEqual([{ target: '/0123abcd.txt', cause: expect.stringContaining('missing') }]);
    expect(check(edit('0123abcd.txt', '0123abcd', 'ffff'))).toEqual([{ target: '/0123abcd.txt', cause: 'does not hold the IndexNow key' }]);
  });

  it('names an AI summary file that leaves out a page or a question', () => {
    expect(check(edit('llms.txt', /- \[CLI reference\].*\n/, ''))).toEqual([{ target: '/llms.txt', cause: 'does not list /cli/' }]);
    expect(check(edit('llms-full.txt', '# CLI reference', '# CLI'))).toEqual([{ target: '/llms-full.txt', cause: 'does not hold the page "CLI reference"' }]);
    expect(check(edit('llms-full.txt', "## Why isn't it a plugin?", '## Why?'))).toEqual([{ target: '/llms-full.txt', cause: expect.stringContaining('plugin') }]);
  });
});
