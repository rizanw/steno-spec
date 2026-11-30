import { existsSync, readdirSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { docPages, githubRef, rewriteLink, type LinkEnv } from '../lib/links.js';

interface Node { type: string; url?: string; children?: Node[] }
interface File { path?: string; history?: string[] }

/** The pages, GitHub ref and file check for the repository at `root`; the AI summaries rewrite links with the same. */
export function repoLinkEnv(root: string): LinkEnv {
  const repo = resolve(root);
  return { pages: docPages(readdirSync(join(repo, 'docs'))), ref: githubRef(), exists: p => existsSync(join(repo, p)) };
}

/**
 * Points each repository link in a doc at its site page or at the file on GitHub. A link to a file that does not
 * exist fails the build, naming the doc and the link, because on GitHub it would be just as broken.
 */
export default function remarkRepoLinks({ root }: { root: string }) {
  const repo = resolve(root);
  const env = repoLinkEnv(repo);
  return (tree: Node, file: File) => {
    const path = file.path ?? file.history?.at(-1);
    if (!path) return;
    const from = relative(repo, path.startsWith('file:') ? fileURLToPath(path) : path).split(sep).join('/');
    if (from.startsWith('..')) return;
    const walk = (node: Node) => {
      if ((node.type === 'link' || node.type === 'definition') && node.url !== undefined) {
        const target = rewriteLink(node.url, from, env);
        if (target.kind === 'missing') throw new Error(`${from}: link "${node.url}" points to ${target.path}, which does not exist`);
        if (target.kind !== 'external') node.url = target.href;
      }
      node.children?.forEach(walk);
    };
    walk(tree);
  };
}
