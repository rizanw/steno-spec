// Product facts the landing page shows, read from the docs and the CLI's package.json at build time, so the page
// cannot drift from the getting-started page or the published package. Each reader throws naming its file.

export interface PackageFacts { name: string; description: string; license: string; repo: string }

const GETTING_STARTED = 'docs/getting-started.md';
const lines = (md: string) => md.replace(/\r\n?/g, '\n').split('\n').map(l => l.trim());

/** The first line that is a command starting with `prefix`; prose that mentions the command does not count. */
function firstCommand(md: string, prefix: string): string | undefined {
  return lines(md).find(l => l === prefix || l.startsWith(prefix + ' '));
}

/** The first `npm install -g` line of the getting-started doc. */
export function installCommand(gettingStartedMd: string): string {
  const cmd = firstCommand(gettingStartedMd, 'npm install -g');
  if (!cmd) throw new Error(`${GETTING_STARTED}: no "npm install -g" line to take the install command from`);
  return cmd;
}

/** The first `steno init` line of the getting-started doc. */
export function initCommand(gettingStartedMd: string): string {
  const cmd = firstCommand(gettingStartedMd, 'steno init');
  if (!cmd) throw new Error(`${GETTING_STARTED}: no "steno init" line to take the setup command from`);
  return cmd;
}

const cells = (row: string) => row.replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());

/** The "Agent" column of the table under `## Supported agents` in the agents doc. */
export function supportedAgents(agentsMd: string): string[] {
  const all = lines(agentsMd);
  const start = all.findIndex(l => /^##\s+Supported agents\s*#*$/.test(l));
  const fail = () => new Error('docs/agents.md: no table with an "Agent" column under "## Supported agents"');
  if (start < 0) throw fail();
  let i = start + 1;
  while (i < all.length && !all[i].startsWith('|') && !/^#{1,2}\s/.test(all[i])) i++;
  if (i >= all.length || !all[i].startsWith('|')) throw fail();
  const col = cells(all[i]).indexOf('Agent');
  if (col < 0) throw fail();
  const agents: string[] = [];
  // Skip the header and its `|---|` separator; the table ends at the first line that is not a row.
  for (i += 2; i < all.length && all[i].startsWith('|'); i++) { const name = cells(all[i])[col]; if (name) agents.push(name); }
  if (!agents.length) throw fail();
  return agents;
}

/** Name, description, licence and repository web address from the CLI's package.json. */
export function packageFacts(pkgJson: string): PackageFacts {
  const file = 'packages/cli/package.json';
  const pkg = JSON.parse(pkgJson) as { name?: string; description?: string; license?: string; repository?: string | { url?: string } };
  const raw = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url;
  for (const [key, v] of Object.entries({ name: pkg.name, description: pkg.description, license: pkg.license, repository: raw })) {
    if (!v) throw new Error(`${file}: no "${key}"`);
  }
  // npm writes `git+https://…/x.git`; a link on the page wants the web address.
  const repo = raw!.replace(/^git\+/, '').replace(/\.git$/, '').replace(/^github:/, 'https://github.com/');
  return { name: pkg.name!, description: pkg.description!, license: pkg.license!, repo };
}

/** The package an install command installs: the last word that is not a flag, without a version. */
export const installedPackage = (cmd: string): string =>
  (cmd.split(/\s+/).slice(3).filter(w => !w.startsWith('-')).pop() ?? '').replace(/(.)@[^/]*$/, '$1');

/** Fails when the getting-started install command installs a package other than the one package.json names. */
export function checkInstallPackage(cmd: string, pkg: PackageFacts): void {
  const installed = installedPackage(cmd);
  if (installed !== pkg.name) {
    throw new Error(`${GETTING_STARTED} installs "${installed}" but packages/cli/package.json is named "${pkg.name}"; make them match`);
  }
}
