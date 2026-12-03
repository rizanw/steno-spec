// The two plain-text files AI assistants look for at the site root (the llms.txt convention): a short one listing
// the doc pages, and a full one holding their text and the FAQ, so an assistant can read the docs in one request.

export interface Page { title: string; url: string; description: string; markdown: string }
export interface SiteInfo { title: string; description: string; url: string }

// A title or description that ran over two lines would break the one-line-per-page list.
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();
// Square brackets in a title would end the link text early.
const linkText = (s: string) => oneLine(s).replace(/[[\]\\]/g, m => '\\' + m);

/** `# title`, `> description`, then one `- [title](url): description` line per page, in the order given. */
export function llmsShort(site: SiteInfo, pages: Page[]): string {
  const lines = pages.map(p => `- [${linkText(p.title)}](${p.url}): ${oneLine(p.description)}`);
  return [`# ${oneLine(site.title)}`, '', `> ${oneLine(site.description)}`, '', `Site: ${site.url}`, '', '## Docs', '', ...lines, ''].join('\n');
}

/** Every page's full text under its own title and address, then the FAQ with each question as a heading. */
export function llmsFull(pages: Page[], faq: { question: string; answerMd: string }[]): string {
  const page = (p: Page) => `# ${oneLine(p.title)}\n\nSource: ${p.url}\n\n${p.markdown.trim()}\n`;
  const qa = faq.map(f => `## ${oneLine(f.question)}\n\n${f.answerMd.trim()}\n`);
  return [...pages.map(page), ['# Questions', '', ...qa].join('\n')].join('\n');
}
