import { describe, expect, it } from 'vitest';
import { scriptJson, softwareApplication } from '../src/lib/jsonld.js';

const facts = { name: 'steno-spec', description: 'Specs.', license: 'MIT', repo: 'https://github.com/o/r' };

describe('softwareApplication', () => {
  it('describes the package as a free developer application', () => {
    expect(softwareApplication(facts, 'https://example.org/')).toEqual({
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'steno-spec',
      description: 'Specs.',
      url: 'https://example.org/',
      applicationCategory: 'DeveloperApplication',
      operatingSystem: 'Windows, macOS, Linux',
      license: 'https://spdx.org/licenses/MIT.html',
      codeRepository: 'https://github.com/o/r',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    });
  });
});

describe('scriptJson', () => {
  it('keeps a description from closing the script element', () => {
    const json = scriptJson(softwareApplication({ ...facts, description: 'a </script><b>' }, 'https://example.org/'));
    expect(json).not.toContain('</script>');
    expect(JSON.parse(json).description).toBe('a </script><b>');
  });
});
