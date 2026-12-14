import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkInstallPackage, initCommand, installCommand, installedPackage, featuredAgents, packageFacts, supportedAgents } from '../src/lib/facts.js';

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

  it('fail naming the doc the command should be in when it is missing', () => {
    expect(() => installCommand('# Installation\n\nNo commands.')).toThrow('docs/installation.md');
    expect(() => initCommand('# Set up your project\n\n```bash\nnpm install -g steno-spec\n```')).toThrow('docs/setup.md');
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

describe('featuredAgents', () => {
  const all = ['Amp', 'Claude Code', 'Cursor', 'Warp'];

  it('shows the featured agents in their own order and counts the rest', () => {
    expect(featuredAgents(all, ['Cursor', 'Claude Code'])).toEqual({ shown: ['Cursor', 'Claude Code'], more: 2 });
    expect(featuredAgents(all, all)).toEqual({ shown: all, more: 0 });
  });

  it('fails naming the agents doc and the agent when a featured one is no longer in the table', () => {
    expect(() => featuredAgents(all, ['Cursor', 'Roo Code'])).toThrow('docs/agents.md: the landing page features Roo Code');
  });
});

describe('packageFacts', () => {
  const pkg = { name: 'steno-spec', version: '1.2.3', description: 'Specs.', license: 'MIT', author: 'o', keywords: ['spec'], repository: { type: 'git', url: 'git+https://github.com/o/r.git' } };

  it('turns the git repository address into its web address', () => {
    expect(packageFacts(JSON.stringify(pkg))).toEqual({ name: 'steno-spec', version: '1.2.3', description: 'Specs.', license: 'MIT', repo: 'https://github.com/o/r', author: 'o', keywords: ['spec'] });
    expect(packageFacts(JSON.stringify({ ...pkg, repository: 'https://github.com/o/r' })).repo).toBe('https://github.com/o/r');
  });

  it('takes only the name from an author given with an email address', () => {
    expect(packageFacts(JSON.stringify({ ...pkg, author: 'O Name <o@example.org> (https://example.org)' })).author).toBe('O Name');
    expect(packageFacts(JSON.stringify({ ...pkg, author: { name: 'O Name', email: 'o@example.org' } })).author).toBe('O Name');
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
    const facts = packageFacts(read('packages/cli/package.json'));
    expect(() => checkInstallPackage(installCommand(read('docs/installation.md')), facts)).not.toThrow();
    expect(initCommand(read('docs/setup.md'))).toMatch(/^steno init/);
    expect(supportedAgents(read('docs/agents.md'))).toContain('Claude Code');
    expect(facts.repo).toMatch(/^https:\/\/github\.com\/[^/]+\/[^/.]+$/);
  });
});
