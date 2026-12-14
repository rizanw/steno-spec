// Structured data for search engines and AI answers, built from the same package facts and docs the pages show, so
// the markup cannot say something the page does not.
import type { PackageFacts } from './facts.js';

const CONTEXT = 'https://schema.org';
const npmUrl = (name: string) => `https://www.npmjs.com/package/${name}`;

export function softwareApplication(f: PackageFacts, site: string): object {
  return {
    '@type': 'SoftwareApplication',
    '@id': `${site}#software`,
    name: f.name,
    alternateName: 'steno',
    description: f.description,
    url: site,
    softwareVersion: f.version,
    applicationCategory: 'DeveloperApplication',
    operatingSystem: 'Windows, macOS, Linux',
    license: `https://spdx.org/licenses/${f.license}.html`,
    author: { '@type': 'Person', name: f.author },
    codeRepository: f.repo,
    downloadUrl: npmUrl(f.name),
    // The npm and GitHub pages are the same project; saying so lets search engines and assistants join them up.
    sameAs: [f.repo, npmUrl(f.name)],
    ...(f.keywords.length && { keywords: f.keywords.join(', ') }),
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  };
}

/** The site itself, which is how a search engine learns the name to show beside its results. */
export const webSite = (name: string, description: string, site: string): object =>
  ({ '@type': 'WebSite', '@id': `${site}#website`, name, description, url: site });

/** Questions with plain-text answers; assistants quote these, so links and code marks are already gone. */
export const faqPage = (entries: { question: string; answer: string }[]): object => ({
  '@type': 'FAQPage',
  mainEntity: entries.map(e => ({ '@type': 'Question', name: e.question, acceptedAnswer: { '@type': 'Answer', text: e.answer } })),
});

export interface DocFacts { title: string; description: string; url: string; modified?: string }

/** A doc page as an article, with the trail back to the landing page. `site` is the landing page's address. */
export function docPage(d: DocFacts, site: string, siteName: string): object[] {
  return [
    {
      '@type': 'TechArticle',
      headline: d.title,
      description: d.description,
      url: d.url,
      mainEntityOfPage: d.url,
      ...(d.modified && { dateModified: d.modified }),
      isPartOf: { '@id': `${site}#website` },
      about: { '@id': `${site}#software` },
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: siteName, item: site },
        { '@type': 'ListItem', position: 2, name: d.title, item: d.url },
      ],
    },
  ];
}

/** One JSON-LD document holding every item, so items can point at each other by `@id`. */
export const graph = (items: object[]): object => ({ '@context': CONTEXT, '@graph': items });

/** JSON for a `<script>` element: `<` is escaped so no value can close the element early. */
export const scriptJson = (data: object): string => JSON.stringify(data).replace(/</g, '\\u003c');
