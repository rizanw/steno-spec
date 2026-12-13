import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { compareVersions, currentMode, fingerprint, installSkills, isVersion, loadUpdateInputs, planUpdate, readConfig, saveConfig, updateFindings, type UpdateInputs } from '../src/index.js';

const SHIPPED = { 'steno-run': 'r2', 'steno-spec': 's2' };
// A copied folder whose differing skills are gone from it, so none of them counts as edited there.
const gone = (folder: string, differs: string[]) => ({ folder, differs, prints: {} });
const base = (over: Partial<UpdateInputs> = {}): UpdateInputs => ({
  version: '0.2.0', shipped: SHIPPED, installed: { ...SHIPPED }, agentFolders: [], missing: [], unknownAgents: [],
  stamp: { version: '0.2.0', skills: { ...SHIPPED } }, ...over,
});

describe('updateFindings', () => {
  it('finds nothing when the release, stamp and folders all match this CLI', () => {
    expect(updateFindings(base({ latest: '0.2.0' }))).toEqual([]);
  });

  it('names both versions and the install command for a newer release', () => {
    expect(updateFindings(base({ latest: '0.3.0' }))).toEqual([{
      kind: 'newer-release', message: 'steno 0.3.0 is out (you have 0.2.0): npm install -g steno-spec',
      command: 'npm install -g steno-spec', current: '0.2.0', latest: '0.3.0',
    }]);
    expect(updateFindings(base({ latest: '0.1.9' }))).toEqual([]);
  });

  it('compares versions as numbers, not text', () => {
    expect(updateFindings(base({ version: '0.9.0', latest: '0.10.0', stamp: { version: '0.9.0', skills: { ...SHIPPED } } }))
      .map(f => f.kind)).toEqual(['newer-release']);
  });

  it('names the skills whose stamped fingerprint differs from the shipped one under an older stamp', () => {
    const f = updateFindings(base({ stamp: { version: '0.1.0', skills: { 'steno-run': 'r1', 'steno-spec': 's2' } } }));
    expect(f).toEqual([{
      kind: 'skills-outdated', message: 'steno skills are out of date (steno-run): steno update', command: 'steno update', skills: ['steno-run'],
    }]);
  });

  it('counts a shipped skill missing from an older stamp as out of date', () => {
    const f = updateFindings(base({ stamp: { version: '0.1.0', skills: { 'steno-run': 'r2' } } }));
    expect(f.map(x => x.skills)).toEqual([['steno-spec']]);
  });

  it('says nothing about skills when an older stamp matches every shipped fingerprint', () => {
    expect(updateFindings(base({ stamp: { version: '0.1.0', skills: { ...SHIPPED } } }))).toEqual([]);
  });

  it('names skills that changed under the same version, as a dev build or a re-published prerelease can', () => {
    const f = updateFindings(base({ stamp: { version: '0.2.0', skills: { 'steno-run': 'r1', 'steno-spec': 's2' } } }));
    expect(f.map(x => [x.kind, x.skills])).toEqual([['skills-outdated', ['steno-run']]]);
  });

  it('names a stamped skill deleted from the main folder, since an update puts it back', () => {
    const f = updateFindings(base({ installed: { 'steno-run': undefined, 'steno-spec': 's2' } }));
    expect(f.map(x => [x.kind, x.skills, x.command])).toEqual([['skills-outdated', ['steno-run'], 'steno update']]);
  });

  it('reports each missing agent folder, with every skill for a skills folder and none for a sub-agent folder', () => {
    const f = updateFindings(base({ missing: ['.cursor/skills', '.claude/agents'] }));
    expect(f).toEqual([
      { kind: 'agent-folder-differs', message: "steno's files are missing from .cursor/skills: steno update", command: 'steno update', folder: '.cursor/skills', skills: ['steno-run', 'steno-spec'] },
      { kind: 'agent-folder-differs', message: "steno's files are missing from .claude/agents: steno update", command: 'steno update', folder: '.claude/agents', skills: [] },
    ]);
  });

  it('points a missing folder to --force when the main folder holds an edit, which a plain update refuses', () => {
    const f = updateFindings(base({ installed: { 'steno-run': 'edited', 'steno-spec': 's2' }, missing: ['.cursor/skills'] }));
    expect(f.map(x => [x.command, x.message])).toEqual([['steno update --force',
      "steno's files are missing from .cursor/skills; steno-run edited in .agents/skills, which steno update --force overwrites"]]);
  });

  it('points outdated skills to --force when the main folder holds an edit, which a plain update refuses', () => {
    const f = updateFindings(base({ installed: { 'steno-run': 'mine', 'steno-spec': 's1' }, stamp: { version: '0.1.0', skills: { 'steno-run': 'r1', 'steno-spec': 's1' } } }));
    expect(f).toEqual([{
      kind: 'skills-outdated', message: 'steno skills are out of date (steno-run, steno-spec); steno-run edited in .agents/skills, which steno update --force overwrites',
      command: 'steno update --force', skills: ['steno-run', 'steno-spec'],
    }]);
  });

  it('ignores a local edit when the stamp is current', () => {
    expect(updateFindings(base({ installed: { 'steno-run': 'edited', 'steno-spec': 's2' } }))).toEqual([]);
  });

  it('compares the installed copies with the shipped ones when there is no stamp', () => {
    const f = updateFindings(base({ stamp: undefined, installed: { 'steno-run': 'r2', 'steno-spec': undefined } }));
    expect(f.map(x => [x.kind, x.skills])).toEqual([['skills-outdated', ['steno-spec']]]);
    expect(updateFindings(base({ stamp: undefined }))).toEqual([]);
  });

  it('says the CLI is older than the skills when the stamp is newer', () => {
    expect(updateFindings(base({ stamp: { version: '0.3.0', skills: { 'steno-run': 'r3' } } }))).toEqual([{
      kind: 'cli-older-than-skills', message: "your steno is older than this project's skills: npm install -g steno-spec",
      command: 'npm install -g steno-spec', current: '0.2.0', latest: '0.3.0',
    }]);
  });

  it('reports each agent folder that differs, and skips one that does not', () => {
    const f = updateFindings(base({ agentFolders: [
      gone('.claude/skills', ['steno-spec', 'steno-run']),
      gone('.cursor/skills', []),
    ] }));
    expect(f).toEqual([{
      kind: 'agent-folder-differs', message: 'steno skills in .claude/skills differ from .agents/skills (steno-run, steno-spec): steno update',
      command: 'steno update', folder: '.claude/skills', skills: ['steno-run', 'steno-spec'],
    }]);
  });

  it('points to --force when a skill was edited in the main folder, since a plain update refuses then', () => {
    const f = updateFindings(base({
      stamp: { version: '0.2.0', skills: { ...SHIPPED } }, installed: { ...SHIPPED, 'steno-spec': 'mine' },
      agentFolders: [gone('.cursor/skills', ['steno-run'])],
    }));
    expect(f).toEqual([{
      kind: 'agent-folder-differs',
      message: 'steno skills in .cursor/skills differ from .agents/skills (steno-run); steno-spec edited in .agents/skills, which steno update --force overwrites',
      command: 'steno update --force', folder: '.cursor/skills', skills: ['steno-run'],
    }]);
  });

  it('points to --force when a skill was edited in the copied folder itself, since a plain update refuses then too', () => {
    const f = updateFindings(base({ agentFolders: [{ folder: '.cursor/skills', differs: ['steno-run'], prints: { 'steno-run': 'mine' } }] }));
    expect(f).toEqual([{
      kind: 'agent-folder-differs',
      message: 'steno skills in .cursor/skills differ from .agents/skills (steno-run); steno-run edited in .cursor/skills, which steno update --force overwrites',
      command: 'steno update --force', folder: '.cursor/skills', skills: ['steno-run'],
    }]);
  });

  it('keeps plain steno update for a copied folder holding an older stamped copy', () => {
    const f = updateFindings(base({ stamp: { version: '0.1.0', skills: { ...SHIPPED, 'steno-run': 'r1' } }, agentFolders: [{ folder: '.cursor/skills', differs: ['steno-run'], prints: { 'steno-run': 'r1' } }] }));
    expect(f.find(x => x.kind === 'agent-folder-differs')?.command).toBe('steno update');
  });

  it('names agent keys this steno does not know, last, with the install command', () => {
    const f = updateFindings(base({ latest: '0.3.0', unknownAgents: ['nobody', 'someone'] }));
    expect(f.map(x => x.kind)).toEqual(['newer-release', 'unknown-agent']);
    expect(f[1]).toEqual({
      kind: 'unknown-agent', command: 'npm install -g steno-spec', agents: ['nobody', 'someone'],
      message: 'this steno does not know the agents nobody, someone in .steno/config.yaml, so they get no skills: npm install -g steno-spec, or fix the name',
    });
  });

  it('lists findings in order: release, skills, agent folders', () => {
    const f = updateFindings(base({ latest: '0.3.0', stamp: { version: '0.1.0', skills: {} }, agentFolders: [gone('.claude/skills', ['steno-run'])] }));
    expect(f.map(x => x.kind)).toEqual(['newer-release', 'skills-outdated', 'agent-folder-differs']);
  });

  it('orders a prerelease after the release before it and before its own release', () => {
    expect(compareVersions('0.5.0-rc.1', '0.4.0')).toBeGreaterThan(0);
    expect(compareVersions('0.5.0-rc.1', '0.5.0')).toBeLessThan(0);
    expect(compareVersions('0.5.0-rc.2', '0.5.0-rc.10')).toBeLessThan(0);
    expect(compareVersions('0.5.0-alpha', '0.5.0-alpha.1')).toBeLessThan(0);
    expect(compareVersions('0.5.0-1', '0.5.0-alpha')).toBeLessThan(0);
    expect(compareVersions('0.5.0+build.7', '0.5.0')).toBe(0);
  });

  it('says the CLI is older when a prerelease installed the skills, rather than calling them out of date', () => {
    const f = updateFindings(base({ version: '0.4.0', stamp: { version: '0.5.0-rc.1', skills: { 'steno-run': 'r3' } } }));
    expect(f.map(x => x.kind)).toEqual(['cli-older-than-skills']);
  });

  it('drops version notices for versions that do not parse', () => {
    for (const odd of ['latest', '', '1.2', '01.x.3', '1.2.3-']) {
      expect(updateFindings(base({ latest: odd }))).toEqual([]);
      expect(updateFindings(base({ stamp: { version: odd, skills: { ...SHIPPED } } }))).toEqual([]);
    }
  });

  it('treats an unparseable stamp version as older, so changed skills are still found', () => {
    const f = updateFindings(base({ stamp: { version: 'garbage', skills: { 'steno-run': 'r1', 'steno-spec': 's2' } } }));
    expect(f.map(x => [x.kind, x.skills])).toEqual([['skills-outdated', ['steno-run']]]);
  });

  it('never throws or gives a version notice for any version that does not parse', () => {
    const odd = fc.string().filter(s => !isVersion(s));
    fc.assert(fc.property(odd, odd, (latest, stamped) => {
      const kinds = updateFindings(base({ latest, stamp: { version: stamped, skills: { ...SHIPPED } } })).map(f => f.kind);
      expect(kinds).not.toContain('newer-release');
      expect(kinds).not.toContain('cli-older-than-skills');
    }));
  });

  it('under an older stamp, names exactly the skills whose stamped fingerprint differs from the shipped one', () => {
    const prints = fc.dictionary(fc.constantFrom('steno-a', 'steno-b', 'steno-c'), fc.constantFrom('x', 'y'));
    fc.assert(fc.property(prints, prints, prints, (shipped, stamped, installed) => {
      const f = updateFindings({ version: '1.0.0', shipped, installed, stamp: { version: '0.9.0', skills: stamped }, agentFolders: [], missing: [], unknownAgents: [] });
      const want = Object.keys(shipped).filter(n => stamped[n] !== shipped[n] || installed[n] === undefined).sort();
      expect(f.find(x => x.kind === 'skills-outdated')?.skills ?? []).toEqual(want);
    }));
  });
});

describe('loadUpdateInputs', () => {
  const write = (root: string, files: Record<string, string>) => {
    for (const [p, text] of Object.entries(files)) { mkdirSync(dirname(join(root, p)), { recursive: true }); writeFileSync(join(root, p), text); }
  };
  // A small shipped set keeps these tests independent of the real skills' content.
  const shippedSrc = (reviewers = true) => {
    const src = mkdtempSync(join(tmpdir(), 'steno-src-'));
    write(src, { 'steno-run/SKILL.md': '# run\n', 'steno-review/SKILL.md': '# review\n', ...(reviewers ? { 'steno-review/reviewers/scope.md': 'Scope.\n' } : {}) });
    return src;
  };
  const project = (agents: string[]) => {
    const root = mkdtempSync(join(tmpdir(), 'steno-updates-'));
    mkdirSync(join(root, '.steno'), { recursive: true });
    saveConfig(root, { agents });
    return root;
  };

  it('reads the stamp and the shipped and installed fingerprints', () => {
    const src = shippedSrc(), root = project([]);
    installSkills(root, src, [], () => 'link', '0.2.0');
    writeFileSync(join(root, '.agents', 'skills', 'steno-run', 'SKILL.md'), '# run, edited\n');
    const i = loadUpdateInputs(root, src, '0.3.0', '0.4.0');
    expect([i.version, i.latest, i.stamp?.version]).toEqual(['0.3.0', '0.4.0', '0.2.0']);
    expect(i.shipped['steno-run']).toBe(fingerprint(join(src, 'steno-run')));
    expect(i.installed['steno-run']).not.toBe(i.shipped['steno-run']);
    expect(i.installed['steno-review']).toBe(i.shipped['steno-review']);
    expect([i.agentFolders, i.missing]).toEqual([[], []]);
  });

  it('reads an uninstalled project as no stamp and no installed skills', () => {
    const src = shippedSrc(), root = project([]);
    const i = loadUpdateInputs(root, src, '0.3.0');
    expect('stamp' in i || 'latest' in i).toBe(false);
    expect(i.installed).toEqual({ 'steno-review': undefined, 'steno-run': undefined });
  });

  it('compares every agent folder with the main one, so a healthy link matches and a stale copy differs', () => {
    const src = shippedSrc(), root = project(['claude', 'cursor', 'codex']);
    installSkills(root, src, ['claude', 'cursor', 'codex'], a => a.key === 'cursor' ? 'copy' : 'link', '0.3.0');
    writeFileSync(join(root, '.cursor', 'skills', 'steno-run', 'SKILL.md'), '# run, stale\n');
    const i = loadUpdateInputs(root, src, '0.3.0');
    expect(i.agentFolders.map(({ folder, differs }) => ({ folder, differs }))).toEqual([{ folder: '.claude/skills', differs: [] }, { folder: '.cursor/skills', differs: ['steno-run'] }]);
    expect(i.agentFolders[1].prints).toEqual({ 'steno-run': fingerprint(join(root, '.cursor', 'skills', 'steno-run')) });
    expect(i.missing).toEqual([]);
  });

  it('reads an agent skills folder that links to the main folder as the main folder, neither missing nor differing', () => {
    const src = shippedSrc(), root = project(['claude']);
    installSkills(root, src, [], () => 'link', '0.3.0');
    mkdirSync(join(root, '.claude'), { recursive: true });
    symlinkSync(join(root, '.agents', 'skills'), join(root, '.claude', 'skills'), 'junction');
    installSkills(root, src, ['claude'], a => currentMode(root, a), '0.3.0');
    const i = loadUpdateInputs(root, src, '0.3.0');
    expect([i.agentFolders, i.missing]).toEqual([[], []]);
    expect(planUpdate(i, { force: false })).toEqual({ upToDate: true, restamp: false });
  });

  // Holds whether the install linked or, where symlinks are refused, copied: either way the entry is gone or stale.
  // A real folder no steno installed is someone's work, so a plain update refuses it; --force puts the link back.
  it.each([
    ['deleted', (dir: string) => rmSync(dir, { recursive: true, force: true }), { install: true, backup: [] }],
    ['replaced by a real folder of unknown content', (dir: string) => { rmSync(dir, { recursive: true, force: true }); write(dir, { 'SKILL.md': '# run, mine\n' }); },
      { refuse: { reason: 'edited-skills', findings: [expect.objectContaining({ file: '.claude/skills/steno-run', rule: 'skills/edited' })] } }],
  ])('finds a linked agent skill that was %s, plans for it, and a full install puts it back', (_, spoil, plan) => {
    const src = shippedSrc(), root = project(['claude']);
    installSkills(root, src, ['claude'], () => 'link', '0.3.0');
    spoil(join(root, '.claude', 'skills', 'steno-run'));
    const i = loadUpdateInputs(root, src, '0.3.0');
    expect(i.agentFolders.map(({ folder, differs }) => ({ folder, differs }))).toEqual([{ folder: '.claude/skills', differs: ['steno-run'] }]);
    expect(updateFindings(i).map(f => [f.kind, f.folder, f.skills])).toEqual([['agent-folder-differs', '.claude/skills', ['steno-run']]]);
    expect(planUpdate(i, { force: false })).toEqual(plan);
    installSkills(root, src, ['claude'], a => currentMode(root, a), '0.3.0');
    expect(planUpdate(loadUpdateInputs(root, src, '0.3.0'), { force: false })).toEqual({ upToDate: true, restamp: false });
  });

  it('lists missing agent folders, and an agent folder holding only the user\'s own skills, but never a native agent', () => {
    const src = shippedSrc(), root = project(['claude', 'cursor', 'codex']);
    write(root, { '.cursor/skills/mine/SKILL.md': '# mine\n' });
    expect(loadUpdateInputs(root, src, '0.3.0').missing).toEqual(['.claude/skills', '.claude/agents', '.cursor/skills']);
  });

  it('lists a missing sub-agent folder only when reviewers are shipped', () => {
    const root = project(['claude']);
    installSkills(root, shippedSrc(), ['claude'], () => 'link', '0.3.0');
    rmSync(join(root, '.claude', 'agents'), { recursive: true });
    expect(loadUpdateInputs(root, shippedSrc(), '0.3.0').missing).toEqual(['.claude/agents']);
    expect(loadUpdateInputs(root, shippedSrc(false), '0.3.0').missing).toEqual([]);
  });

  it('lists the sub-agent folder when one reviewer definition is deleted from it', () => {
    const src = shippedSrc(), root = project(['claude']);
    installSkills(root, src, ['claude'], () => 'link', '0.3.0');
    rmSync(join(root, '.claude', 'agents', 'steno-reviewer-scope.md'));
    expect(loadUpdateInputs(root, src, '0.3.0').missing).toEqual(['.claude/agents']);
  });

  // `update --check` and every plugin warning come from the findings, and `steno update` acts on the plan: when the
  // two disagree, a plugin never offers the refresh that would repair the project.
  it.each([
    ['a copied agent folder deleted', (root: string) => rmSync(join(root, '.cursor', 'skills'), { recursive: true })],
    ['an agent added to the config after the install', (root: string) => saveConfig(root, { agents: ['claude', 'cursor', 'gemini'] })],
    ['a skill deleted from the main folder', (root: string) => rmSync(join(root, '.agents', 'skills', 'steno-run'), { recursive: true })],
    ['one reviewer definition deleted', (root: string) => rmSync(join(root, '.claude', 'agents', 'steno-reviewer-scope.md'))],
    ['a linked skill deleted', (root: string) => rmSync(join(root, '.claude', 'skills', 'steno-run'), { recursive: true })],
    ['nothing changed', () => {}],
    ['a skill edited in the main folder while a newer steno ships another', (root: string, src: string) => {
      write(root, { '.agents/skills/steno-run/SKILL.md': '# run, mine\n' });
      write(src, { 'steno-review/SKILL.md': '# review, newer\n' });
    }],
    ['a skill edited in a copied agent folder', (root: string) => write(root, { '.cursor/skills/steno-run/SKILL.md': '# run, mine\n' })],
  ])('reports something exactly when an update would change the project, with a command that is not refused: %s', (_, spoil) => {
    const src = shippedSrc(), root = project(['claude', 'cursor']);
    installSkills(root, src, ['claude', 'cursor'], a => a.key === 'cursor' ? 'copy' : 'link', '0.3.0');
    spoil(root, src);
    const i = loadUpdateInputs(root, src, '0.3.0');
    const plan = planUpdate(i, { force: false });
    const findings = updateFindings(i);
    expect(findings.length > 0).toBe(!('upToDate' in plan));
    expect('refuse' in plan).toBe(findings.some(f => f.command.endsWith('--force')));
    if ('refuse' in plan) expect(planUpdate(i, { force: true })).toMatchObject({ install: true });
    installSkills(root, src, readConfig(root).config.agents, a => currentMode(root, a), '0.3.0');
    expect(updateFindings(loadUpdateInputs(root, src, '0.3.0'))).toEqual([]);
  });

  it('lists agent keys it does not know apart, with no folder of theirs to compare or to be missing', () => {
    const src = shippedSrc(), root = project(['nobody']);
    const i = loadUpdateInputs(root, src, '0.3.0');
    expect(i.missing).toEqual([]);
    expect(i.unknownAgents).toEqual(['nobody']);
  });
});
