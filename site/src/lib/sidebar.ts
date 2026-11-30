/**
 * The sidebar, in order, as `docs/` file names. The landing page links and the not-found page read this same list,
 * so a doc is listed in one place.
 */
export const SIDEBAR_ORDER = ['getting-started', 'concepts', 'cli', 'agents', 'json-contract'];

/**
 * Docs a build would turn into pages that no navigation links to: every `docs/*.md` except the FAQ, whose answers
 * sit on the landing page, must be in the sidebar order.
 */
export const unlisted = (docFiles: string[], order: string[]): string[] =>
  docFiles.filter(f => f.endsWith('.md') && f !== 'faq.md' && !order.includes(f.slice(0, -3)));
