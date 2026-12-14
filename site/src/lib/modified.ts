// When a doc last changed, from git: the sitemap's `lastmod` and a doc page's `dateModified` both read it here, so a
// search engine is never told two dates for one page. astro.config.mjs loads this with Node's type stripping, so it
// imports nothing but Node built-ins.
import { execFileSync } from 'node:child_process';

const cache = new Map<string, string | undefined>();

/**
 * The commit date of the last change to `file` (relative to `root`) as an ISO date, or undefined when git cannot
 * say: no git, a file never committed. A shallow clone gives the tip's date for every file; that only overstates
 * how fresh a page is, which is why the build does not fail on it.
 */
export function lastModified(root: string, file: string): string | undefined {
  const key = `${root}\0${file}`;
  if (!cache.has(key)) {
    let date: string | undefined;
    try { date = execFileSync('git', ['log', '-1', '--format=%cI', '--', file], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || undefined; }
    catch { date = undefined; }
    cache.set(key, date);
  }
  return cache.get(key);
}

/** The `docs/` file a site address was built from, such as `docs/cli.md` for `/docs/cli/`, or undefined for any other page. */
export const docFileOf = (pathname: string): string | undefined => {
  const name = /^\/docs\/([^/]+)\/?$/.exec(pathname)?.[1];
  return name === undefined ? undefined : `docs/${name}.md`;
};
