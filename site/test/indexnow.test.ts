import { describe, expect, it } from 'vitest';
import { keyPath, sitemapLocs, submission } from '../src/lib/indexnow.js';

describe('sitemapLocs', () => {
  it('reads every address a sitemap lists, decoding XML entities', () => {
    const xml = '<urlset><url><loc>https://example.org/</loc><lastmod>2026-01-01</lastmod></url><url><loc> https://example.org/a?x=1&amp;y=2 </loc></url></urlset>';
    expect(sitemapLocs(xml)).toEqual(['https://example.org/', 'https://example.org/a?x=1&y=2']);
  });
});

describe('submission', () => {
  it('sends the key with where the site serves it', () => {
    expect(submission('https://example.org/', ['https://example.org/', 'https://example.org/docs/cli/'], 'abc')).toEqual({
      host: 'example.org', key: 'abc', keyLocation: 'https://example.org/abc.txt', urlList: ['https://example.org/', 'https://example.org/docs/cli/'],
    });
  });

  it('leaves out addresses on another host, ones that are not addresses, and repeats', () => {
    const urls = ['https://example.org/a/', 'https://other.org/a/', 'not a url', 'https://example.org/a/'];
    expect(submission('https://example.org/', urls, 'abc').urlList).toEqual(['https://example.org/a/']);
  });

  it('serves the key at the root, so it covers every address on the host', () => {
    expect(keyPath('abc')).toBe('/abc.txt');
  });
});
