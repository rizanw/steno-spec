// IndexNow tells Bing, Yandex, Naver, Seznam and Yep that pages changed, so they crawl them now rather than on their
// own schedule. Google does not take part. The key is public by design: the site serves it at `keyLocation` to
// prove a submission comes from whoever controls the domain. Changing it needs no other step; the site and the
// submission both read it here.
//
// `scripts/check.mjs` and `scripts/indexnow.mjs` load this file with Node's own type stripping, so it imports nothing.

export const INDEXNOW_KEY = 'bc2baac0ded132510c40914c5d14086c';

/** One address shared by every search engine that takes part; each passes submissions on to the others. */
export const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow';

/** Where the site serves the key. At the root, so it covers every address on the host. */
export const keyPath = (key: string): string => `/${key}.txt`;

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** The addresses a sitemap or sitemap index lists, in order. */
export const sitemapLocs = (xml: string): string[] =>
  [...xml.matchAll(/<loc>\s*([^<]*?)\s*<\/loc>/g)].map(m => m[1].replace(/&(amp|lt|gt|quot|apos);/g, (_, e: string) => ENTITIES[e]));

export interface Submission { host: string; key: string; keyLocation: string; urlList: string[] }

/**
 * The request body for `urls` on `site`. IndexNow rejects a whole submission that holds an address on another host,
 * so any such address is left out rather than sent.
 */
export function submission(site: string, urls: string[], key = INDEXNOW_KEY): Submission {
  const host = new URL(site).host;
  const urlList = [...new Set(urls)].filter(u => { try { return new URL(u).host === host; } catch { return false; } });
  return { host, key, keyLocation: new URL(keyPath(key), site).href, urlList };
}
