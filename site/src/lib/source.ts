// Reads a doc from `docs/` as it is on disk: the docs carry no frontmatter, because the same files must read
// cleanly on GitHub, so a page's title and description come from the Markdown itself.

export interface Source { title: string; description: string; body: string; hasNext: boolean }

const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const TITLE = /^ {0,3}# +(.*?)\s*#*\s*$/;
// Lines that open a block which is not prose: headings, tables, lists, quotes, HTML, indented code, rules.
const NOT_PROSE = /^( {0,3}(#{1,6}(\s|$)|\||[-*+](\s|$)|\d+[.)](\s|$)|>|<|([-*_])( *\6){2,} *$)| {4}|\t)/;
// A paragraph that is only bold text, such as `**Protocol version: 1**`, is a label, not a description.
const BOLD_ONLY = /^(\*\*|__)[^*_]+\1$/;
const NEXT = /^ {0,3}## +Next\s*$/;

/** Split the lines after the title into blocks, keeping a fenced code block whole even across blank lines. */
function blocks(lines: string[]): { lines: string[]; code: boolean }[] {
  const out: { lines: string[]; code: boolean }[] = [];
  let cur: string[] = [];
  const flush = () => { if (cur.length) out.push({ lines: cur, code: false }); cur = []; };
  for (let i = 0; i < lines.length; i++) {
    const open = FENCE.exec(lines[i]);
    if (open) {
      flush();
      const mark = open[1];
      const code = [lines[i]];
      while (++i < lines.length) { code.push(lines[i]); if (lines[i].trim().startsWith(mark[0].repeat(mark.length))) break; }
      out.push({ lines: code, code: true });
    } else if (lines[i].trim() === '') flush();
    else cur.push(lines[i]);
  }
  flush();
  return out;
}

/** Inline Markdown to the text a reader sees: link text, code without backticks, no emphasis marks. */
export function plainText(md: string): string {
  return md
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\[[^\]]*\]/g, '$1')
    .replace(/`+([^`]+?)`+/g, '$1')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(^|[^\w*])\*([^*\s][^*]*?)\*(?!\w)/g, '$1$2')
    .replace(/(^|\W)_([^_\s][^_]*?)_(?!\w)/g, '$1$2')
    .replace(/\\\n|\s+/g, ' ')
    .trim();
}

/** Title from the first `# ` heading, description from the first prose paragraph after it, body without the title. */
export function readSource(md: string, file: string): Source {
  const lines = md.replace(/\r\n?/g, '\n').split('\n');
  let at = -1;
  for (let i = 0; i < lines.length && at < 0; i++) {
    const open = FENCE.exec(lines[i]);
    if (open) { const mark = open[1]; while (++i < lines.length && !lines[i].trim().startsWith(mark[0].repeat(mark.length))); continue; }
    if (TITLE.test(lines[i])) at = i;
  }
  if (at < 0) throw new Error(`${file}: no first heading ("# Title") to take the page title from`);
  const title = plainText(TITLE.exec(lines[at])![1]);
  if (!title) throw new Error(`${file}: the first heading is empty`);
  const para = blocks(lines.slice(at + 1)).find(b => !b.code && !NOT_PROSE.test(b.lines[0]) && !BOLD_ONLY.test(b.lines.join(' ').trim()));
  if (!para) throw new Error(`${file}: no prose paragraph after the first heading to take the page description from`);
  const body = [...lines.slice(0, at), ...lines.slice(at + 1)].join('\n').replace(/^\n+/, '');
  // A doc that ends with its own `## Next` section already says where to go, so the site leaves out its "Next" link.
  const hasNext = blocks(lines.slice(at + 1)).some(b => !b.code && NEXT.test(b.lines[0]));
  return { title, description: plainText(para.lines.join('\n')), body, hasNext };
}
