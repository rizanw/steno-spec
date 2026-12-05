/** The sidebar's groups, in order, each listing its docs by `docs/` file name. A doc is listed here and nowhere else. */
export const SIDEBAR_GROUPS: { label: string; docs: string[] }[] = [
  { label: 'Start', docs: ['installation', 'setup', 'quickstart'] },
  { label: 'Integrations', docs: ['agents', 'plugins', 'egm', 'kiro'] },
  { label: 'Reference', docs: ['cli', 'json-contract'] },
  { label: 'Learn more', docs: ['concepts', 'faq'] },
];

/** Every doc in sidebar order, ignoring the groups; the landing page links and the not-found page read this list. */
export const SIDEBAR_ORDER = SIDEBAR_GROUPS.flatMap(g => g.docs);

/** The site address of a doc, by `docs/` file name without `.md`. The docs live under `/docs/`, apart from the landing page. */
export const docUrl = (name: string): string => `/docs/${name}/`;

/** Where `/docs/` itself sends a visitor: the first doc in the sidebar. */
export const DOCS_HOME = docUrl(SIDEBAR_ORDER[0]);

/**
 * Docs that only point to the pages that replaced them. READMEs already published on npm, the VS Code Marketplace,
 * Open VSX, Paseo and Orca link to these files on GitHub, so they stay in `docs/`; the site builds no page from them.
 * A file can be deleted once no published README links to it.
 */
export const MOVED_DOCS = ['getting-started.md'];

/** Docs a build would turn into pages that no navigation links to: every `docs/*.md` not moved must be in the sidebar order. */
export const unlisted = (docFiles: string[], order: string[], moved: string[] = MOVED_DOCS): string[] =>
  docFiles.filter(f => f.endsWith('.md') && !moved.includes(f) && !order.includes(f.slice(0, -3)));
