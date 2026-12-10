// Links in `docs/*.md` are written for GitHub: relative paths into the repository. On the site those paths do
// not exist, so each one becomes either the site page built from that doc or the file on GitHub.
import { posix } from 'node:path';

export type LinkTarget = { kind: 'page' | 'github'; href: string } | { kind: 'external' } | { kind: 'missing'; path: string };
export interface LinkEnv { pages: Map<string, string>; ref: string; exists: (repoPath: string) => boolean; isDir: (repoPath: string) => boolean }

export const REPO = 'https://github.com/rizanw/steno-spec';

/** The branch, tag or commit GitHub links point at: `STENO_REF` lets a release build pin its own tag. */
export const githubRef = (env: Record<string, string | undefined> = process.env): string => env.STENO_REF || 'main';

const SCHEME = /^([a-z][a-z0-9+.-]*:|\/\/)/i;

/** Where a link in the repository file `from` (such as `docs/cli.md`) should point on the site. */
export function rewriteLink(href: string, from: string, env: LinkEnv): LinkTarget {
  if (SCHEME.test(href) || href.startsWith('#') || href === '') return { kind: 'external' };
  const hashAt = href.indexOf('#');
  const raw = hashAt < 0 ? href : href.slice(0, hashAt);
  const anchor = hashAt < 0 ? '' : href.slice(hashAt);
  let rel: string;
  try { rel = decodeURI(raw.split('?')[0]); } catch { rel = raw.split('?')[0]; }
  // GitHub reads a leading slash as the repository root, not the site root.
  const path = rel.startsWith('/') ? posix.normalize(rel.slice(1)) : posix.join(posix.dirname(from), rel);
  const clean = path.replace(/\/+$/, '') || '.';
  if (clean === '..' || clean.startsWith('../')) return { kind: 'missing', path: clean };
  const page = env.pages.get(clean);
  if (page !== undefined) return { kind: 'page', href: anchor ? page.replace(/#.*$/, '') + anchor : page };
  if (clean === '.') return { kind: 'github', href: `${REPO}/tree/${env.ref}${anchor}` };
  // GitHub serves a folder under `tree/` and a file under `blob/`; the wrong one is a 404 or a redirect.
  if (env.exists(clean)) return { kind: 'github', href: `${REPO}/${env.isDir(clean) ? 'tree' : 'blob'}/${env.ref}/${encodeURI(clean)}${anchor}` };
  return { kind: 'missing', path: clean };
}

// A code span, an inline link `[text](href "title")` or a reference definition `[label]: href`. Code spans are
// matched so they are skipped; images (`![alt](src)`) are not links and are left as they are.
const TOKEN = /(`+)[\s\S]*?\1|(?<!!)(\[(?:[^\]\\]|\\.)*\]\()(\s*)(<[^>]*>|[^\s)]+)|^( {0,3}\[[^\]]+\]:[ \t]*)(<[^>]*>|\S+)/gm;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;

/** Rewrite every link in a Markdown text, leaving code alone; a link to a file that does not exist throws. */
export function rewriteMarkdown(md: string, from: string, env: LinkEnv): string {
  const fix = (href: string): string => {
    const bracketed = href.startsWith('<') && href.endsWith('>');
    const target = rewriteLink(bracketed ? href.slice(1, -1) : href, from, env);
    if (target.kind === 'missing') throw new Error(`${from}: link "${href}" points to ${target.path}, which does not exist`);
    if (target.kind === 'external') return href;
    return bracketed ? `<${target.href}>` : target.href;
  };
  const prose = (text: string) => text.replace(TOKEN, (m, ticks, open, sp, href, lead, defHref) =>
    ticks ? m : open ? open + sp + fix(href) : lead + fix(defHref));
  const lines = md.split('\n');
  const out: string[] = [];
  let chunk: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const open = FENCE.exec(lines[i]);
    if (!open) { chunk.push(lines[i]); continue; }
    out.push(...prose(chunk.join('\n')).split('\n')); chunk = [];
    out.push(lines[i]);
    const close = open[1][0].repeat(open[1].length);
    while (++i < lines.length) { out.push(lines[i]); if (lines[i].trim().startsWith(close)) break; }
  }
  if (chunk.length) out.push(...prose(chunk.join('\n')).split('\n'));
  return out.join('\n');
}

/** Site addresses of the docs: each doc page at `/<name>/`. */
export function docPages(docFiles: string[]): Map<string, string> {
  return new Map(docFiles.filter(f => f.endsWith('.md')).map(f => [`docs/${f}`, `/${f.slice(0, -3)}/`]));
}
