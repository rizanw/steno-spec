// Links in `docs/*.md` are written for GitHub: relative paths into the repository. On the site those paths do
// not exist, so each one becomes either the site page built from that doc or the file on GitHub.
import { posix } from 'node:path';
import { docUrl } from './sidebar.js';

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
const INDENTED = /^( {4}|\t)/;
const LIST_ITEM = /^ {0,3}([-*+]|\d+[.)])(\s|$)/;

/**
 * Rewrite every link in a Markdown text, leaving code alone; a link to a file that does not exist throws. `finish`
 * gets each link's final address, the ones left as they are included, for a caller that must change them all.
 */
export function rewriteMarkdown(md: string, from: string, env: LinkEnv, finish: (href: string) => string = h => h): string {
  const fix = (href: string): string => {
    const bracketed = href.startsWith('<') && href.endsWith('>');
    const raw = bracketed ? href.slice(1, -1) : href;
    const target = rewriteLink(raw, from, env);
    if (target.kind === 'missing') throw new Error(`${from}: link "${href}" points to ${target.path}, which does not exist`);
    const done = finish(target.kind === 'external' ? raw : target.href);
    return bracketed ? `<${done}>` : done;
  };
  const prose = (text: string) => text.replace(TOKEN, (m, ticks, open, sp, href, lead, defHref) =>
    ticks ? m : open ? open + sp + fix(href) : lead + fix(defHref));
  const lines = md.split('\n');
  const out: string[] = [];
  let chunk: string[] = [];
  const flush = () => { if (chunk.length) out.push(...prose(chunk.join('\n')).split('\n')); chunk = []; };
  // Indented code starts after a blank line. Inside a list, indented lines are usually the item's own text, so they
  // are read as prose there; a list ends at a blank line followed by unindented text.
  let blank = true;
  let inList = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const open = FENCE.exec(line);
    if (open) {
      flush();
      out.push(line);
      const close = open[1][0].repeat(open[1].length);
      while (++i < lines.length) { out.push(lines[i]); if (lines[i].trim().startsWith(close)) break; }
      blank = false;
    } else if (line.trim() === '') { chunk.push(line); blank = true; }
    else if (blank && !inList && INDENTED.test(line)) {
      flush();
      out.push(line);
      while (i + 1 < lines.length && (INDENTED.test(lines[i + 1]) || lines[i + 1].trim() === '')) out.push(lines[++i]);
      blank = lines[i].trim() === '';
    } else {
      if (LIST_ITEM.test(line)) inList = true;
      else if (blank && !INDENTED.test(line)) inList = false;
      chunk.push(line);
      blank = false;
    }
  }
  flush();
  return out.join('\n');
}

/** Site addresses of the docs: each doc page at `/docs/<name>/`. */
export function docPages(docFiles: string[]): Map<string, string> {
  return new Map(docFiles.filter(f => f.endsWith('.md')).map(f => [`docs/${f}`, docUrl(f.slice(0, -3))]));
}
