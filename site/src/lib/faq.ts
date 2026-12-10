// The FAQ on the landing page comes from docs/faq.md: each `## ` heading is a question, and the Markdown up to the
// next one is its answer. The title and intro above the first question show only on the FAQ's own page.

export interface FaqEntry { question: string; answerMd: string }

const FENCE = /^ {0,3}(`{3,}|~{3,})/;
// Closing `#`s count only after a space, as on GitHub, so a question ending in `C#` keeps its hash.
const QUESTION = /^## +(.*?)(?:\s+#+)?\s*$/;

/** Every question with its answer, in file order; a `## ` line inside a code block is not a question. */
export function parseFaq(md: string): FaqEntry[] {
  const out: FaqEntry[] = [];
  let cur: { question: string; lines: string[] } | undefined;
  let fence = '';
  const flush = () => { if (cur) out.push({ question: cur.question, answerMd: cur.lines.join('\n').trim() }); };
  for (const line of md.replace(/\r\n?/g, '\n').split('\n')) {
    const open = FENCE.exec(line);
    if (fence) { if (line.trim().startsWith(fence)) fence = ''; }
    else if (open) fence = open[1][0].repeat(open[1].length);
    else {
      const q = QUESTION.exec(line);
      if (q) { flush(); cur = { question: q[1], lines: [] }; continue; }
    }
    cur?.lines.push(line);
  }
  flush();
  return out;
}

/** The FAQ, failing naming the file when it is missing or asks nothing, since the landing page would show nothing. */
export function readFaq(md: string | undefined): FaqEntry[] {
  if (md === undefined) throw new Error('docs/faq.md: missing; the landing page takes its FAQ from it');
  const faq = parseFaq(md);
  if (!faq.length) throw new Error('docs/faq.md: no "## " question; each question is a "## " heading with its answer below');
  return faq;
}
