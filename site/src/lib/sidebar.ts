/** The sidebar's groups, in order, each listing its docs by `docs/` file name. A doc is listed here and nowhere else. */
export const SIDEBAR_GROUPS: { label: string; docs: string[] }[] = [
  { label: 'Start', docs: ['installation', 'setup', 'quickstart'] },
  { label: 'Use', docs: ['agents'] },
  { label: 'Reference', docs: ['cli', 'json-contract'] },
  { label: 'Learn more', docs: ['concepts'] },
];

/** Every doc in sidebar order, ignoring the groups; the landing page links and the not-found page read this list. */
export const SIDEBAR_ORDER = SIDEBAR_GROUPS.flatMap(g => g.docs);

/**
 * Docs a build would turn into pages that no navigation links to: every `docs/*.md` except the FAQ, whose answers
 * sit on the landing page, must be in the sidebar order.
 */
export const unlisted = (docFiles: string[], order: string[]): string[] =>
  docFiles.filter(f => f.endsWith('.md') && f !== 'faq.md' && !order.includes(f.slice(0, -3)));
