// Checks the finished build in `site/dist` before it goes live: `pnpm --filter steno-site check`, after `build`.
// The facts the pages must show are read here by the same parsers the build uses, so the check and the pages
// agree on what the sources say. Node loads the `.ts` modules by stripping their types; they import nothing local.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { checkSite } from '../src/lib/check.ts';
import { FEATURED_AGENTS, featuredAgents, initCommand, installCommand, packageFacts, supportedAgents } from '../src/lib/facts.ts';
import { readFaq } from '../src/lib/faq.ts';
import { INDEXNOW_KEY, keyPath } from '../src/lib/indexnow.ts';
import { SIDEBAR_ORDER, docUrl } from '../src/lib/sidebar.ts';
import { readSource } from '../src/lib/source.ts';

const SITE = fileURLToPath(new URL('..', import.meta.url));
const ROOT = join(SITE, '..');
const read = path => readFileSync(join(ROOT, ...path.split('/')), 'utf8');

// The four stages the landing page draws; docs/concepts.md names them under "Phases and gates".
const STAGES = ['Requirements', 'Design', 'Tasks', 'Execute'];

let problems;
try {
  const pkg = packageFacts(read('packages/cli/package.json'));
  const sidebar = SIDEBAR_ORDER.map(name => {
    const file = `docs/${name}.md`;
    return { file, url: docUrl(name), title: readSource(read(file), file).title };
  });
  const agents = featuredAgents(supportedAgents(read('docs/agents.md')), FEATURED_AGENTS);
  const expect = {
    sidebar, install: installCommand(read('docs/installation.md')), init: initCommand(read('docs/setup.md')), packageName: pkg.name, repo: pkg.repo,
    agents: agents.shown, moreAgents: agents.more, stages: STAGES, faqQuestions: readFaq(read('docs/faq.md')).map(f => f.question),
    indexNow: { path: keyPath(INDEXNOW_KEY), key: INDEXNOW_KEY },
  };
  // One address per line, added at launch and only ever appended to; blank lines and `#` notes are skipped.
  const launch = read('site/launch-urls.txt').split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#'));
  problems = checkSite(join(SITE, 'dist'), launch, expect);
} catch (err) {
  problems = [{ target: 'site check', cause: err instanceof Error ? err.message : String(err) }];
}

for (const { target, cause } of problems) console.error(`${target}: ${cause}`);
if (problems.length) {
  console.error(`\n${problems.length} problem${problems.length === 1 ? '' : 's'}; the site must not go live like this.`);
  process.exitCode = 1;
} else {
  const pages = readdirSync(join(SITE, 'dist'), { recursive: true }).filter(f => String(f).endsWith('.html')).length;
  console.log(`site check: ${pages} pages, no problems`);
}
