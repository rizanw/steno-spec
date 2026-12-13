import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { AGENTS, reviewerAgent, REVIEWER_AGENT_PREFIX } from '../src/index.js';

const reviewersDir = join(__dirname, '..', '..', 'skills', 'skills', 'steno-review', 'reviewers');

describe('reviewer agents', () => {
  it('turns a persona into a read-only agent definition', () => {
    const { file, content } = reviewerAgent('clarity', '# Reviewer: clarity  (stages: requirements, design, tasks)\nFlag ambiguity.\nOutput: `- [high] id: x`.\n');
    expect(file).toBe('steno-reviewer-clarity.md');
    const [, frontmatter, body] = content.split('---\n');
    expect(frontmatter).toContain('name: steno-reviewer-clarity\n');
    expect(frontmatter).toContain('tools: Read, Grep, Glob\n');
    expect(frontmatter).toMatch(/description: .*Stages - requirements, design, tasks\./);
    expect(frontmatter).not.toMatch(/Write|Edit|Bash/);
    expect(body).toContain('Flag ambiguity.');
    expect(body).toContain('never create or edit a file');
  });

  it('produces a valid single-line description for every shipped persona', () => {
    const personas = readdirSync(reviewersDir).filter(f => f.endsWith('.md'));
    expect(personas.length).toBeGreaterThanOrEqual(5);
    for (const f of personas) {
      const { file, content } = reviewerAgent(f.replace(/\.md$/, ''), readFileSync(join(reviewersDir, f), 'utf8'));
      expect(file.startsWith(REVIEWER_AGENT_PREFIX)).toBe(true);
      const description = content.split('\n').find(l => l.startsWith('description: '))!;
      expect(description).not.toContain('Stages - any');
      expect(description.slice('description: '.length)).not.toMatch(/[:#]\s|^\s|["']/);   // stays a plain YAML scalar
    }
  });

  it('is installed only for agents with a known sub-agent folder', () => {
    expect(AGENTS.filter(a => a.subagentsDir).map(a => a.key)).toEqual(['claude']);
  });
});

describe('agent table', () => {
  it('lists the agents set up first, with their folders and notes', () => {
    expect(AGENTS.slice(0, 8)).toEqual([
      { key: 'codex', label: 'OpenAI Codex', skillsDir: '.agents/skills', native: true },
      { key: 'opencode', label: 'OpenCode', skillsDir: '.agents/skills', native: true },
      { key: 'antigravity', label: 'Google Antigravity', skillsDir: '.agents/skills', native: true },
      { key: 'claude', label: 'Claude Code', skillsDir: '.claude/skills', subagentsDir: '.claude/agents' },
      { key: 'cursor', label: 'Cursor', skillsDir: '.cursor/skills' },
      { key: 'copilot', label: 'GitHub Copilot', skillsDir: '.github/skills' },
      { key: 'gemini', label: 'Gemini CLI', skillsDir: '.gemini/skills' },
      { key: 'kiro', label: 'Kiro', skillsDir: '.kiro/skills', note: 'set specsDir: .kiro/specs in .steno/config.yaml to share specs with Kiro' },
    ]);
  });

  it('gives every agent a different key', () => {
    const keys = AGENTS.map(a => a.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('gives every agent that reads .agents/skills itself a key, with nothing to link or install', () => {
    const native = AGENTS.slice(15);
    expect(native.map(a => a.key)).toEqual([
      'amp', 'auggie', 'boldcreate', 'crush', 'dsh', 'devin', 'droid', 'forgecode', 'hermes', 'junie', 'kilo',
      'minimax', 'vibe', 'muse', 'pi', 'qwen', 'rovo', 'warp', 'zcode', 'zoo']);
    for (const a of native) expect(a).toEqual({ key: a.key, label: a.label, skillsDir: '.agents/skills', native: true });
  });

  it('gives these agents a skills folder of their own, with no sub-agent folder or note', () => {
    expect(AGENTS.slice(8, 15)).toEqual([
      { key: 'bob', label: 'IBM Bob', skillsDir: '.bob/skills' },
      { key: 'cline', label: 'Cline', skillsDir: '.cline/skills' },
      { key: 'codearts', label: 'CodeArts', skillsDir: '.codeartsdoer/skills' },
      { key: 'codebuddy', label: 'CodeBuddy', skillsDir: '.codebuddy/skills' },
      { key: 'grok', label: 'Grok Build', skillsDir: '.grok/skills' },
      { key: 'qoder', label: 'Qoder', skillsDir: '.qoder/skills' },
      { key: 'trae', label: 'Trae', skillsDir: '.trae/skills' },
    ]);
    for (const a of AGENTS.slice(8, 15)) {
      expect(a.native).toBeUndefined();
      expect(a.subagentsDir).toBeUndefined();
      expect(a.note).toBeUndefined();
    }
  });
  it('matches the table in docs/agents.md: one row per agent, with its label, key and skills folder', () => {
    const doc = readFileSync(join(__dirname, '..', '..', '..', 'docs', 'agents.md'), 'utf8');
    // the first table under the heading; the page has other tables further down
    const lines = doc.slice(doc.indexOf('## Supported agents')).split('\n');
    const start = lines.findIndex(l => l.startsWith('| Agent |'));
    const end = lines.findIndex((l, i) => i > start && !l.startsWith('|'));
    const rows = lines.slice(start + 2, end).map(l => l.split('|').slice(1, 4).map(c => c.trim()));
    const expected = AGENTS.map(a => [a.label, `\`${a.key}\``, `\`${a.skillsDir}/\``]);
    const byKey = (x: string[], y: string[]) => x[1].localeCompare(y[1]);
    expect(rows.sort(byKey)).toEqual(expected.sort(byKey));
  });
});

describe('reviewer config', () => {
  it("defaults to steno's own reviewers and only an explicit egm hands off", async () => {
    const { mkdtempSync, mkdirSync, writeFileSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { loadConfig, configTemplate } = await import('../src/index.js');
    const project = (line?: string) => {
      const root = mkdtempSync(join(tmpdir(), 'steno-cfg-'));
      mkdirSync(join(root, '.steno'));
      if (line !== undefined) writeFileSync(join(root, '.steno', 'config.yaml'), `${line}\n`);
      return root;
    };
    expect(loadConfig(project()).reviewer).toBe('default');
    expect(loadConfig(project('reviewer: default')).reviewer).toBe('default');
    expect(loadConfig(project('reviewer: something-else')).reviewer).toBe('default');
    expect(loadConfig(project('reviewer: egm')).reviewer).toBe('egm');
    expect(configTemplate()).toMatch(/^reviewer: default\b/m);
  });
});

describe('linkOrCopy', () => {
  async function setup() {
    const { mkdtempSync, mkdirSync, writeFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const { tmpdir } = await import('node:os');
    const r = mkdtempSync(join(tmpdir(), 'steno-link-'));
    mkdirSync(join(r, 'canonical', 'skill'), { recursive: true });
    writeFileSync(join(r, 'canonical', 'skill', 'SKILL.md'), 'hi');
    mkdirSync(join(r, 'agent'));
    return { r, dst: join(r, 'agent', 'skill'), target: join('..', 'canonical', 'skill') };
  }
  const throwing = (code: string) => (() => { throw Object.assign(new Error(code), { code }); }) as never;

  it('copies when symlinks are refused with EPERM (Windows without Developer Mode)', async () => {
    const { linkOrCopy } = await import('../src/index.js');
    const { readFileSync, lstatSync } = await import('node:fs');
    const { dst, target } = await setup();
    expect(linkOrCopy(target, dst, false, throwing('EPERM'))).toBe('copy');
    expect(lstatSync(dst).isSymbolicLink()).toBe(false);
    expect(readFileSync(`${dst}/SKILL.md`, 'utf8')).toBe('hi');
  });

  it('rethrows other errors and links when allowed', async () => {
    const { linkOrCopy } = await import('../src/index.js');
    const { lstatSync } = await import('node:fs');
    const { dst, target } = await setup();
    expect(() => linkOrCopy(target, dst, false, throwing('ENOSPC'))).toThrow('ENOSPC');
    expect(linkOrCopy(target, dst, true)).toBe('copy');
    const second = await setup();
    if (process.platform !== 'win32') {
      expect(linkOrCopy(second.target, second.dst, false)).toBe('link');
      expect(lstatSync(second.dst).isSymbolicLink()).toBe(true);
    }
  });
});
