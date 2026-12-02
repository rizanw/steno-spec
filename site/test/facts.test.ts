import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkInstallPackage, initCommand, installCommand, installedPackage, packageFacts, supportedAgents } from '../src/lib/facts.js';

const repo = join(import.meta.dirname, '..', '..');
const read = (path: string) => readFileSync(join(repo, path), 'utf8');

const GUIDE = [
  '# Getting started', '', 'Install with `npm install -g other` in prose, which is not the command.', '',
  '```bash', 'npm install -g steno-spec', '```', '', '```bash', 'code --install-extension x', '```', '',
  '```bash', 'steno init --agent claude', '```', '', '```text', 'initialised ./.steno', '```', '', '```bash', 'steno init', '```',
].join('\n');

describe('installCommand and initCommand', () => {
  it('take the first command line, not a mention in prose', () => {
    expect(installCommand(GUIDE)).toBe('npm install -g steno-spec');
    expect(initCommand(GUIDE)).toBe('steno init --agent claude');
  });

  it('fail naming the getting-started doc when a command is missing', () => {
    expect(() => installCommand('# Getting started\n\nNo commands.')).toThrow('docs/getting-started.md');
    expect(() => initCommand('# Getting started\n\n```bash\nnpm install -g steno-spec\n```')).toThrow('docs/getting-started.md');
  });
});

describe('supportedAgents', () => {
  const md = [
    '# Agents', '', '## Supported agents', '', 'Keys:', '',
    '| Key | Agent | Notes |', '|---|---|---|', '| `claude` | Claude Code | a \\| b |', '| `cursor` | Cursor | |', '',
    '### Any other agent', '', '| Key | Agent |', '|---|---|', '| x | Not this one |',
  ].join('\n');

  it('reads the Agent column of the table under the heading, wherever the column sits', () => {
    expect(supportedAgents(md)).toEqual(['Claude Code', 'Cursor']);
  });

  it('fails naming the agents doc without the heading or the table', () => {
    expect(() => supportedAgents('# Agents\n\n| Key | Agent |\n|---|---|\n| a | A |')).toThrow('docs/agents.md');
    expect(() => supportedAgents('# Agents\n\n## Supported agents\n\nNone yet.\n\n## Next\n\n| Agent |\n|---|\n| A |')).toThrow('docs/agents.md');
    expect(() => supportedAgents('## Supported agents\n\n| Key | Name |\n|---|---|\n| a | A |')).toThrow('docs/agents.md');
  });
});

describe('packageFacts', () => {
  const pkg = { name: 'steno-spec', description: 'Specs.', license: 'MIT', repository: { type: 'git', url: 'git+https://github.com/o/r.git' } };

  it('turns the git repository address into its web address', () => {
    expect(packageFacts(JSON.stringify(pkg))).toEqual({ name: 'steno-spec', description: 'Specs.', license: 'MIT', repo: 'https://github.com/o/r' });
    expect(packageFacts(JSON.stringify({ ...pkg, repository: 'https://github.com/o/r' })).repo).toBe('https://github.com/o/r');
  });

  it('fails naming package.json and the missing field', () => {
    expect(() => packageFacts(JSON.stringify({ ...pkg, license: undefined }))).toThrow(/packages\/cli\/package\.json.*license/);
  });
});

describe('checkInstallPackage', () => {
  const facts = { name: 'steno-spec', description: '', license: '', repo: '' };

  it('passes when the install command installs the package', () => {
    expect(installedPackage('npm install -g steno-spec@latest')).toBe('steno-spec');
    expect(() => checkInstallPackage('npm install -g steno-spec', facts)).not.toThrow();
  });

  it('fails naming both packages when they differ', () => {
    expect(() => checkInstallPackage('npm install -g steno-cli', facts)).toThrow(/steno-cli.*steno-spec/);
  });
});

describe('the repository sources', () => {
  it('give an install command for the published package, a setup command and agents', () => {
    const guide = read('docs/getting-started.md');
    const facts = packageFacts(read('packages/cli/package.json'));
    expect(() => checkInstallPackage(installCommand(guide), facts)).not.toThrow();
    expect(initCommand(guide)).toMatch(/^steno init/);
    expect(supportedAgents(read('docs/agents.md'))).toContain('Claude Code');
    expect(facts.repo).toMatch(/^https:\/\/github\.com\/[^/]+\/[^/.]+$/);
  });
});
