import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { docPage, faqPage, graph, scriptJson, softwareApplication } from '../src/lib/jsonld.js';
import { docFileOf, lastModified } from '../src/lib/modified.js';

const facts = { name: 'steno-spec', version: '1.2.3', description: 'Specs.', license: 'MIT', repo: 'https://github.com/o/r', author: 'o', keywords: ['spec', 'ears'] };
const site = 'https://example.org/';

describe('softwareApplication', () => {
  it('describes the package as a free developer application, tied to its npm and GitHub pages', () => {
    expect(softwareApplication(facts, site)).toEqual({
      '@type': 'SoftwareApplication',
      '@id': 'https://example.org/#software',
      name: 'steno-spec',
      alternateName: 'steno',
      description: 'Specs.',
      url: site,
      softwareVersion: '1.2.3',
      applicationCategory: 'DeveloperApplication',
      operatingSystem: 'Windows, macOS, Linux',
      license: 'https://spdx.org/licenses/MIT.html',
      author: { '@type': 'Person', name: 'o' },
      codeRepository: 'https://github.com/o/r',
      downloadUrl: 'https://www.npmjs.com/package/steno-spec',
      sameAs: ['https://github.com/o/r', 'https://www.npmjs.com/package/steno-spec'],
      keywords: 'spec, ears',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    });
  });

  it('leaves keywords out when the package has none', () => {
    expect(softwareApplication({ ...facts, keywords: [] }, site)).not.toHaveProperty('keywords');
  });
});

describe('faqPage', () => {
  it('gives each question its answer', () => {
    expect(faqPage([{ question: 'Why?', answer: 'Because.' }])).toEqual({
      '@type': 'FAQPage',
      mainEntity: [{ '@type': 'Question', name: 'Why?', acceptedAnswer: { '@type': 'Answer', text: 'Because.' } }],
    });
  });
});

describe('docPage', () => {
  const doc = { title: 'CLI', description: 'Every command.', url: 'https://example.org/docs/cli/' };

  it('describes the page as an article with a trail from the landing page', () => {
    const [article, trail] = docPage({ ...doc, modified: '2026-01-02T03:04:05Z' }, site, 'steno') as Record<string, any>[];
    expect(article).toMatchObject({ '@type': 'TechArticle', headline: 'CLI', description: 'Every command.', dateModified: '2026-01-02T03:04:05Z', isPartOf: { '@id': 'https://example.org/#website' } });
    expect(trail.itemListElement.map((i: { name: string; item: string }) => [i.name, i.item])).toEqual([['steno', site], ['CLI', doc.url]]);
  });

  it('leaves the date out when git cannot give one', () => {
    expect(docPage(doc, site, 'steno')[0]).not.toHaveProperty('dateModified');
  });
});

describe('scriptJson', () => {
  it('keeps a description from closing the script element', () => {
    const json = scriptJson(graph([softwareApplication({ ...facts, description: 'a </script><b>' }, site)]));
    expect(json).not.toContain('</script>');
    expect(JSON.parse(json)['@graph'][0].description).toBe('a </script><b>');
  });
});

describe('docFileOf', () => {
  it('names the doc a doc page was built from, and nothing for other pages', () => {
    expect(docFileOf('/docs/cli/')).toBe('docs/cli.md');
    expect(docFileOf('/docs/cli')).toBe('docs/cli.md');
    expect(docFileOf('/')).toBeUndefined();
    expect(docFileOf('/docs/')).toBeUndefined();
    expect(docFileOf('/404.html')).toBeUndefined();
  });
});

describe('lastModified', () => {
  it('gives the date of the last commit that changed the file', () => {
    expect(lastModified(join(import.meta.dirname, '..', '..'), 'package.json')).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
  });

  it('gives no date, rather than failing, outside a git repository or for a file never committed', () => {
    expect(lastModified(import.meta.dirname, 'no-such-file.md')).toBeUndefined();
  });
});
