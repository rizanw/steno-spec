// Tells IndexNow that every page in the live sitemap may have changed: `node scripts/indexnow.mjs <site address>`.
// site-publish.yml runs it once the deploy is live, since a search engine that crawls before then finds the old pages.
// The site is published only on a release, and is small, so sending every page each time costs nothing worth saving.
import { INDEXNOW_ENDPOINT, sitemapLocs, submission } from '../src/lib/indexnow.ts';

const site = process.argv[2];
if (!site) { console.error('usage: node scripts/indexnow.mjs <site address>'); process.exit(2); }

const get = async url => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.text();
};

try {
  const maps = sitemapLocs(await get(new URL('/sitemap-index.xml', site).href));
  const urls = (await Promise.all(maps.map(get))).flatMap(sitemapLocs);
  const body = submission(site, urls);
  if (!body.urlList.length) throw new Error('the live sitemap lists no page on this host');
  const res = await fetch(INDEXNOW_ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify(body) });
  // 200 and 202 both mean accepted; 202 only says the key file has not been fetched yet.
  if (res.status !== 200 && res.status !== 202) throw new Error(`${INDEXNOW_ENDPOINT}: HTTP ${res.status} ${await res.text()}`);
  console.log(`IndexNow: sent ${body.urlList.length} pages (HTTP ${res.status})`);
} catch (err) {
  console.error(`IndexNow: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
}
