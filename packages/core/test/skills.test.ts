import { describe, it, expect } from 'vitest';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { agentByKey, backupSkills, currentMode, fingerprint, installSkills, planUpdate, readStamp, writeStamp, SKILLS_BACKUP, STAMP_FILE, type InstallResult, type UpdateInputs } from '../src/index.js';
import { RELEASED_SKILLS } from '../src/released-skills.js';

const skillsDir = join(__dirname, '..', '..', 'skills', 'skills');
const read = (name: string) => readFileSync(join(skillsDir, name, 'SKILL.md'), 'utf8');

// The editor calls these skills with a spec name, so each one has to work on just that spec.
describe('skills accept a spec name', () => {
  const called = ['steno-brainstorm', 'steno-spec', 'steno-design', 'steno-tasks', 'steno-review', 'steno-run'];

  it.each(called)('%s has a Spec name section that appends the name to steno commands', name => {
    const text = read(name);
    expect(text).toMatch(/^## Spec name$/m);
    const section = text.split(/^## Spec name$/m)[1].split(/^## /m)[0];
    expect(section).toContain('append the spec name to every steno command');
  });

  it('keeps the spec name off steno new and steno quick', () => {
    for (const name of ['steno-brainstorm', 'steno-spec', 'steno-design', 'steno-tasks']) {
      const section = read(name).split(/^## Spec name$/m)[1].split(/^## /m)[0];
      expect(section).toContain('never to `steno new` or `steno quick`');
    }
  });

  it('steno-review reads the stage first, then the spec name', () => {
    const section = read('steno-review').split(/^## Spec name$/m)[1].split(/^## /m)[0];
    expect(section).toMatch(/stage first, then .*spec name/);
    expect(section).toContain('the first word is the stage');
  });
});

// status and next are where update notices appear, so every skill that runs them says what to do with one.
describe('skills that run status or next', () => {
  const LINE = 'If a steno command prints a `steno:` update notice or an `updates` field, tell the user; never install or upgrade steno or a plugin, and run `steno update` only when the user asks.';
  const runners = readdirSync(skillsDir).filter(name => /steno (status|next)\b/.test(read(name)));

  it('include the design, run, spec and tasks skills', () => {
    expect(runners).toEqual(expect.arrayContaining(['steno-design', 'steno-run', 'steno-spec', 'steno-tasks']));
  });

  it.each(runners)('%s tells the agent to report an update notice and never act on it', name => {
    expect(read(name)).toContain(LINE);
  });
});

describe('skill fingerprints', () => {
  const tmp = () => mkdtempSync(join(tmpdir(), 'steno-skills-'));
  const folder = (files: [string, string][]) => {
    const dir = tmp();
    for (const [p, text] of files) { mkdirSync(dirname(join(dir, p)), { recursive: true }); writeFileSync(join(dir, p), text); }
    return dir;
  };
  const files: [string, string][] = [['SKILL.md', '# run\nstep one\n'], ['notes/a.md', 'a\n'], ['b.md', 'b\nc\n']];

  it('ignores line endings', () => {
    expect(fingerprint(folder(files.map(([p, t]) => [p, t.replace(/\n/g, '\r\n')])))).toBe(fingerprint(folder(files)));
  });

  it('ignores the order the files were written in', () => {
    expect(fingerprint(folder([...files].reverse()))).toBe(fingerprint(folder(files)));
  });

  it('changes with a content byte or a renamed file', () => {
    const base = fingerprint(folder(files));
    expect(base).toMatch(/^[0-9a-f]{64}$/);
    expect(fingerprint(folder([['SKILL.md', '# run\nstep One\n'], ...files.slice(1)]))).not.toBe(base);
    expect(fingerprint(folder([['SKILL.md', files[0][1]], ['notes/z.md', 'a\n'], files[2]]))).not.toBe(base);
  });

  it("counts the review skill's reviewer definitions as part of that skill", () => {
    const review: [string, string][] = [['SKILL.md', '# review\n'], ['reviewers/clarity.md', 'Flag ambiguity.\n']];
    expect(fingerprint(folder([review[0], ['reviewers/clarity.md', 'Flag vagueness.\n']]))).not.toBe(fingerprint(folder(review)));
  });

  it('is undefined for a missing folder', () => {
    expect(fingerprint(join(tmp(), 'nope'))).toBeUndefined();
  });
});

describe('skills stamp', () => {
  const root = () => mkdtempSync(join(tmpdir(), 'steno-stamp-'));
  const writeRaw = (r: string, text: string) => { mkdirSync(join(r, '.agents', 'skills'), { recursive: true }); writeFileSync(join(r, '.agents', 'skills', STAMP_FILE), text); };

  it('writes into the main skills folder and reads back', () => {
    const r = root();
    writeStamp(r, { version: '0.3.0', skills: { 'steno-run': 'b', 'steno-design': 'a' } });
    expect(existsSync(join(r, '.agents', 'skills', '.steno-stamp'))).toBe(true);
    expect(readStamp(r)).toEqual({ version: '0.3.0', skills: { 'steno-design': 'a', 'steno-run': 'b' } });
  });

  it.each([
    ['missing', undefined],
    ['not JSON', '{ version: 0.3'],
    ['without a version', JSON.stringify({ skills: { 'steno-run': 'a' } })],
    ['with a version that is not a string', JSON.stringify({ version: 3, skills: {} })],
    ['null', 'null'],
    ['with a version that does not parse', JSON.stringify({ version: 'garbage', skills: { 'steno-run': 'a' } })],
  ])('reads a stamp that is %s as undefined', (_, text) => {
    const r = root();
    if (text !== undefined) writeRaw(r, text);
    expect(readStamp(r)).toBeUndefined();
  });

  it('keeps the version when the skills record is malformed', () => {
    const r = root();
    writeRaw(r, JSON.stringify({ version: '0.2.0', skills: ['x'] }));
    expect(readStamp(r)).toEqual({ version: '0.2.0', skills: {} });
  });
});

describe('installSkills', () => {
  const claude = agentByKey('claude')!, cursor = agentByKey('cursor')!, codex = agentByKey('codex')!;
  // Windows without Developer Mode refuses symlinks and the installer copies instead; links are asserted only where they were made.
  const linkedOrFallback = (p: string, r: InstallResult) => expect(lstatSync(p).isSymbolicLink()).toBe(!r.copiedFallback);
  const project = (files: Record<string, string> = {}) => {
    const r = mkdtempSync(join(tmpdir(), 'steno-install-'));
    for (const [p, text] of Object.entries(files)) { mkdirSync(dirname(join(r, p)), { recursive: true }); writeFileSync(join(r, p), text); }
    return r;
  };

  it('links one agent and copies another, as each mode asks', () => {
    const r = project();
    const res = installSkills(r, skillsDir, ['claude', 'cursor', 'codex'], a => a.key === 'cursor' ? 'copy' : 'link', '0.3.0');
    expect(res.skills).toContain('steno-run');
    linkedOrFallback(join(r, '.claude', 'skills', 'steno-run'), res);
    expect(lstatSync(join(r, '.cursor', 'skills', 'steno-run')).isSymbolicLink()).toBe(false);
    expect(existsSync(join(r, '.cursor', 'skills', 'steno-run', 'SKILL.md'))).toBe(true);
    expect(res.agents.codex).toBe(join(r, '.agents', 'skills'));
    expect(res.reviewers.claude?.length).toBeGreaterThanOrEqual(5);
    expect(existsSync(join(r, '.claude', 'agents', 'steno-reviewer-clarity.md'))).toBe(true);
    expect(currentMode(r, cursor)).toBe('copy');
    expect(currentMode(r, claude)).toBe(res.copiedFallback ? 'copy' : 'link');
    expect(currentMode(r, codex)).toBe('link');
  });

  it("stamps the running version with each shipped skill's fingerprint", () => {
    const r = project();
    installSkills(r, skillsDir, [], () => 'link', '0.3.0');
    const stamp = readStamp(r)!;
    expect(stamp.version).toBe('0.3.0');
    expect(Object.keys(stamp.skills).sort()).toEqual(readdirSync(skillsDir).sort());
    expect(stamp.skills['steno-review']).toBe(fingerprint(join(skillsDir, 'steno-review')));
  });

  it('skips an agent key it does not know instead of failing after the main folder was written', () => {
    const r = project();
    const res = installSkills(r, skillsDir, ['nobody', 'cursor'], () => 'copy', '0.3.0');
    expect(Object.keys(res.agents)).toEqual(['cursor']);
    expect(readStamp(r)?.version).toBe('0.3.0');
  });

  it('installs a configured agent whose folders are missing, linked by default', () => {
    const r = project();
    expect(currentMode(r, claude)).toBe('link');
    const res = installSkills(r, skillsDir, ['claude'], a => currentMode(r, a), '0.3.0');
    linkedOrFallback(join(r, '.claude', 'skills', 'steno-spec'), res);
    expect(existsSync(join(r, '.claude', 'agents', 'steno-reviewer-scope.md'))).toBe(true);
  });

  // A junction needs no Developer Mode on Windows, and elsewhere the type is ignored and a plain link is made.
  const linkFolder = (target: string, path: string) => { mkdirSync(dirname(path), { recursive: true }); symlinkSync(target, path, 'junction'); };

  it("installs once when the agent's skills folder is a link to the main folder, keeping every skill", () => {
    const r = project();
    installSkills(r, skillsDir, [], () => 'link', '0.2.0');
    linkFolder(join(r, '.agents', 'skills'), join(r, '.claude', 'skills'));
    // The agent folder holds steno's skills as real folders, which would read as a copied install.
    expect(currentMode(r, claude)).toBe('link');
    const res = installSkills(r, skillsDir, ['claude'], a => currentMode(r, a), '0.3.0');
    expect(res.agents.claude).toBe(join(r, '.agents', 'skills'));
    for (const name of readdirSync(skillsDir)) {
      expect(lstatSync(join(r, '.agents', 'skills', name)).isSymbolicLink()).toBe(false);
      expect(fingerprint(join(r, '.agents', 'skills', name))).toBe(fingerprint(join(skillsDir, name)));
    }
    expect(lstatSync(join(r, '.claude', 'skills')).isSymbolicLink()).toBe(true);
    expect(existsSync(join(r, '.claude', 'agents', 'steno-reviewer-scope.md'))).toBe(true);
  });

  it('with no agents writes only the main skills folder and the stamp', () => {
    const r = project();
    installSkills(r, skillsDir, [], () => 'link', '0.3.0');
    expect(readdirSync(r)).toEqual(['.agents']);
    expect(readdirSync(join(r, '.agents', 'skills')).sort()).toEqual([STAMP_FILE, ...readdirSync(skillsDir)].sort());
  });

  it("leaves the config, specs, steering, AGENTS.md and the user's own skills alone", () => {
    const files = {
      '.steno/config.yaml': 'agents: [claude]\n', '.steno/specs/a/requirements.md': '# R\n', '.steno/steering/product.md': '# P\n',
      'AGENTS.md': '# mine\n', '.agents/skills/my-skill/SKILL.md': 'mine\n', '.claude/skills/my-own/SKILL.md': 'mine\n',
    };
    const r = project(files);
    installSkills(r, skillsDir, ['claude'], () => 'copy', '0.3.0');
    for (const [p, text] of Object.entries(files)) expect(readFileSync(join(r, p), 'utf8')).toBe(text);
    expect(currentMode(r, claude)).toBe('copy');
  });
});

describe('planUpdate', () => {
  const SHIPPED = { 'steno-run': 'r2', 'steno-spec': 's2' };
  const inputs = (over: Partial<UpdateInputs> = {}): UpdateInputs => ({
    version: '0.3.0', shipped: SHIPPED, installed: { 'steno-run': 'r1', 'steno-spec': 's1' }, agentFolders: [], missing: [], unknownAgents: [],
    stamp: { version: '0.2.0', skills: { 'steno-run': 'r1', 'steno-spec': 's1' } }, ...over,
  });
  const NO = { force: false }, FORCE = { force: true };
  const INSTALL = { install: true, backup: [] };
  const edited = (...files: string[]) => ({ refuse: { reason: 'edited-skills', findings: files.map(file => ({
    file, line: 1, severity: 'error', rule: 'skills/edited', message: `${file} was changed since steno installed it; steno update --force overwrites it`,
  })) } });
  const released = RELEASED_SKILLS['steno-run'][0];

  it('refuses when the skills were installed by a newer steno, unless forced', () => {
    const i = inputs({ stamp: { version: '0.4.0', skills: { 'steno-run': 'r1', 'steno-spec': 's1' } } });
    expect(planUpdate(i, NO)).toEqual({ refuse: { reason: 'cli-older', findings: [] } });
    expect(planUpdate(i, FORCE)).toEqual(INSTALL);
  });

  it('refuses skills from a newer prerelease too, and not from an older one', () => {
    const skills = { 'steno-run': 'r1', 'steno-spec': 's1' };
    expect(planUpdate(inputs({ stamp: { version: '0.4.0-rc.1', skills } }), NO)).toEqual({ refuse: { reason: 'cli-older', findings: [] } });
    expect(planUpdate(inputs({ stamp: { version: '0.3.0-rc.1', skills } }), NO)).toEqual(INSTALL);
  });

  it('is up to date when everything matches, restamping only a stamp that is missing or from another version', () => {
    const same = { installed: { ...SHIPPED } };
    expect(planUpdate(inputs({ ...same, stamp: { version: '0.3.0', skills: { ...SHIPPED } } }), NO)).toEqual({ upToDate: true, restamp: false });
    expect(planUpdate(inputs({ ...same, stamp: { version: '0.2.0', skills: { ...SHIPPED } } }), NO)).toEqual({ upToDate: true, restamp: true });
    expect(planUpdate(inputs({ ...same, stamp: undefined }), NO)).toEqual({ upToDate: true, restamp: true });
  });

  it('reinstalls everything when forced, even when everything matches', () => {
    expect(planUpdate(inputs({ installed: { ...SHIPPED }, stamp: { version: '0.3.0', skills: { ...SHIPPED } } }), FORCE)).toEqual(INSTALL);
  });

  it('is not up to date while a copied agent folder differs or an agent folder is missing', () => {
    const same = { installed: { ...SHIPPED }, stamp: { version: '0.3.0', skills: { ...SHIPPED } } };
    expect(planUpdate(inputs({ ...same, agentFolders: [{ folder: '.cursor/skills', differs: ['steno-run'], prints: {} }] }), NO)).toEqual(INSTALL);
    expect(planUpdate(inputs({ ...same, missing: ['.claude/skills'] }), NO)).toEqual(INSTALL);
  });

  it('refuses with one diagnostic per skill edited since the stamp, and overwrites them when forced', () => {
    const i = inputs({ installed: { 'steno-run': 'mine', 'steno-spec': 's1' } });
    expect(planUpdate(i, NO)).toEqual(edited('.agents/skills/steno-run'));
    expect(planUpdate(i, FORCE)).toEqual({ ...INSTALL, overwritten: ['.agents/skills/steno-run'] });
  });

  it('does not count a missing skill folder or a skill absent from the stamp as edited', () => {
    expect(planUpdate(inputs({ installed: { 'steno-run': undefined, 'steno-spec': 's1' } }), NO)).toEqual(INSTALL);
    expect(planUpdate(inputs({ installed: { 'steno-run': 'r1', 'steno-spec': 'other' }, stamp: { version: '0.2.0', skills: { 'steno-run': 'r1' } } }), NO)).toEqual(INSTALL);
  });

  it('refuses a skill edited in a copied agent folder, naming that folder, and overwrites it when forced', () => {
    const i = inputs({ agentFolders: [{ folder: '.cursor/skills', differs: ['steno-run', 'steno-spec'], prints: { 'steno-run': 'mine', 'steno-spec': 's1' } }] });
    expect(planUpdate(i, NO)).toEqual(edited('.cursor/skills/steno-run'));
    expect(planUpdate(i, FORCE)).toEqual({ ...INSTALL, overwritten: ['.cursor/skills/steno-run'] });
  });

  it('lets a copied agent folder holding an older steno copy, or none, be overwritten', () => {
    const prints = { 'steno-run': released, 'steno-spec': undefined };
    expect(planUpdate(inputs({ agentFolders: [{ folder: '.cursor/skills', differs: ['steno-run', 'steno-spec'], prints }] }), NO)).toEqual(INSTALL);
  });

  it('without a stamp, overwrites a released version and keeps aside any skill no steno release shipped, forced or not', () => {
    const i = inputs({
      stamp: undefined, installed: { 'steno-run': released, 'steno-spec': 'mine' },
      agentFolders: [{ folder: '.cursor/skills', differs: ['steno-run'], prints: { 'steno-run': 'mine too' } }],
    });
    expect(planUpdate(i, NO)).toEqual({ install: true, backup: ['.agents/skills/steno-spec', '.cursor/skills/steno-run'] });
    expect(planUpdate(i, FORCE)).toEqual({ install: true, backup: ['.agents/skills/steno-spec', '.cursor/skills/steno-run'] });
  });
});

describe('backupSkills', () => {
  it('copies each folder under the backup folder at the same path, replacing an older copy', () => {
    const r = mkdtempSync(join(tmpdir(), 'steno-backup-'));
    const put = (p: string, text: string) => { mkdirSync(dirname(join(r, p)), { recursive: true }); writeFileSync(join(r, p), text); };
    put('.agents/skills/steno-run/SKILL.md', '# mine\n');
    put('.cursor/skills/steno-run/SKILL.md', '# mine too\n');
    put(`${SKILLS_BACKUP}/.agents/skills/steno-run/old.md`, 'old\n');
    expect(backupSkills(r, ['.agents/skills/steno-run', '.cursor/skills/steno-run'])).toEqual([`${SKILLS_BACKUP}/.agents/skills/steno-run`, `${SKILLS_BACKUP}/.cursor/skills/steno-run`]);
    expect(readdirSync(join(r, ...SKILLS_BACKUP.split('/'), '.agents', 'skills', 'steno-run'))).toEqual(['SKILL.md']);
    expect(readFileSync(join(r, ...SKILLS_BACKUP.split('/'), '.cursor', 'skills', 'steno-run', 'SKILL.md'), 'utf8')).toBe('# mine too\n');
  });
});

describe('released skill fingerprints', () => {
  it('name only skills steno still ships', () => {
    for (const name of Object.keys(RELEASED_SKILLS)) expect(existsSync(join(skillsDir, name)), name).toBe(true);
  });
});
