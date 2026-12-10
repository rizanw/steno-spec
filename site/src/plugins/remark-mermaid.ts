interface Node { type: string; lang?: string | null; value?: string; children?: Node[] }

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Turns each ```mermaid block into `<pre class="mermaid">` holding the diagram source, which the page script draws
 * as a diagram. GitHub draws the same blocks itself, so the docs stay plain Markdown. Without scripts the reader
 * still gets the source as text, which is why it is escaped here rather than left to the code highlighter.
 */
export default function remarkMermaid() {
  return (tree: Node) => {
    const walk = (node: Node) => node.children?.forEach((child, i) => {
      if (child.type === 'code' && child.lang === 'mermaid') node.children![i] = { type: 'html', value: `<pre class="mermaid">${escape(child.value ?? '')}</pre>` };
      else walk(child);
    });
    walk(tree);
  };
}
