// Structured data for search engines and AI answers: steno described as a software application, from the same
// package facts the landing page shows.
import type { PackageFacts } from './facts.js';

export function softwareApplication(f: PackageFacts, site: string): object {
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: f.name,
    description: f.description,
    url: site,
    applicationCategory: 'DeveloperApplication',
    operatingSystem: 'Windows, macOS, Linux',
    license: `https://spdx.org/licenses/${f.license}.html`,
    codeRepository: f.repo,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  };
}

/** JSON for a `<script>` element: `<` is escaped so no value can close the element early. */
export const scriptJson = (data: object): string => JSON.stringify(data).replace(/</g, '\\u003c');
