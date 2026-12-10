import { describe, expect, it } from 'vitest';
import remarkMermaid from '../src/plugins/remark-mermaid.js';

const code = (lang: string | null, value: string) => ({ type: 'code', lang, value });

describe('remarkMermaid', () => {
  it('hands mermaid blocks to the page script as escaped source', () => {
    const tree = { type: 'root', children: [{ type: 'blockquote', children: [code('mermaid', 'a["x<br/>y"] --> b & c')] }] };
    remarkMermaid()(tree);
    expect(tree.children[0].children[0]).toEqual({ type: 'html', value: '<pre class="mermaid">a["x&lt;br/&gt;y"] --&gt; b &amp; c</pre>' });
  });

  it('leaves other code blocks to the highlighter', () => {
    const tree = { type: 'root', children: [code('ts', 'let a = 1'), code(null, 'plain')] };
    remarkMermaid()(tree);
    expect(tree.children).toEqual([code('ts', 'let a = 1'), code(null, 'plain')]);
  });
});
