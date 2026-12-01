// Draws the `<pre class="mermaid">` blocks the Markdown plugin leaves on a page. Mermaid is large, so it is
// fetched only on a page that has a diagram, and redrawn in the site's colours whenever the theme switches.
const blocks = [...document.querySelectorAll<HTMLElement>('pre.mermaid')];

if (blocks.length) {
  for (const b of blocks) b.dataset.source = b.textContent ?? '';
  const { default: mermaid } = await import('mermaid');
  const draw = async () => {
    const css = getComputedStyle(document.documentElement);
    const v = (name: string) => css.getPropertyValue(name).trim();
    mermaid.initialize({
      startOnLoad: false,
      theme: 'base',
      fontFamily: v('--sl-font') || 'system-ui, sans-serif',
      themeVariables: {
        darkMode: document.documentElement.dataset.theme === 'dark',
        background: v('--sl-color-bg'),
        primaryColor: v('--sl-color-accent-low'),
        primaryBorderColor: v('--sl-color-accent'),
        primaryTextColor: v('--sl-color-white'),
        lineColor: v('--sl-color-gray-3'),
        textColor: v('--sl-color-gray-2'),
        edgeLabelBackground: v('--sl-color-bg'),
      },
    });
    for (const b of blocks) { b.removeAttribute('data-processed'); b.textContent = b.dataset.source ?? ''; }
    await mermaid.run({ nodes: blocks });
    // Mermaid shrinks a diagram to fit the column, and a wide one fits only at a size where its text cannot be read;
    // below three quarters of its own width the box scrolls sideways instead.
    for (const svg of blocks.map(b => b.querySelector('svg'))) {
      const width = svg?.viewBox.baseVal.width;
      if (width) svg.style.minWidth = `${Math.round(width * 0.75)}px`;
    }
  };
  await draw();
  new MutationObserver(() => void draw()).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
}
