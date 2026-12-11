import { describe, it, expect } from 'vitest';
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, parse, resolve, sep } from 'node:path';
import { AGENTS, DEFAULT_CONFIG, checkSkillsDir, realTarget, sameFolder, skillsDirReason, skillsDirRefusal, usableSkillsDirs, type RealPath, type SkillsDirCheck } from '../src/index.js';

const ROOT = resolve('/proj');
const at = (...segs: string[]) => join(ROOT, ...segs);

/**
 * A made-up disk. `dirs` are the folders that exist under the project (their parents exist too), `links` maps a path
 * to the folder it points at, and `foldCase` makes names match without regard to letter case, as on macOS and Windows.
 * The lookup answers with the spelling the disk holds and throws for anything that is not there.
 */
function disk(dirs: string[] = [], opts: { links?: Record<string, string>; foldCase?: boolean; extra?: string[] } = {}): RealPath {
  const fsRoot = parse(ROOT).root;
  const existing = new Set<string>([fsRoot]);
  for (const d of [ROOT, ...dirs.map(d => at(...d.split('/'))), ...(opts.extra ?? [])])
    for (let p = d; !existing.has(p); p = resolve(p, '..')) existing.add(p);
  const links = new Map(Object.entries(opts.links ?? {}));
  const find = (p: string) => existing.has(p) ? p : opts.foldCase ? [...existing].find(e => e.toLowerCase() === p.toLowerCase()) : undefined;
  return p => {
    let cur = fsRoot;
    for (const seg of resolve(p).slice(fsRoot.length).split(sep).filter(Boolean)) {
      const next = join(cur, seg);
      const found = find(links.get(next) ?? next);
      if (!found) throw Object.assign(new Error(`ENOENT: ${p}`), { code: 'ENOENT' });
      cur = found;
    }
    return cur;
  };
}

const check = (given: string, real: RealPath = disk(), config = DEFAULT_CONFIG) => checkSkillsDir(ROOT, given, config, real);

describe('realTarget', () => {
  it('takes the real path of the nearest folder that exists and appends the rest as given', () => {
    const real = disk(['tools'], { links: { [at('alias')]: at('tools') } });
    expect(realTarget(at('tools'), real)).toBe(at('tools'));
    expect(realTarget(at('alias', 'New', 'skills'), real)).toBe(at('tools', 'New', 'skills'));
    expect(realTarget(at('none', 'yet'), real)).toBe(at('none', 'yet'));
  });

  it('answers with the spelling the disk holds for the part that exists', () => {
    expect(realTarget(at('TOOLS', 'Sub'), disk(['Tools'], { foldCase: true }))).toBe(at('Tools', 'Sub'));
  });
});

describe('checkSkillsDir', () => {
  it('accepts a folder of its own and records it relative to the project with forward slashes', () => {
    expect(check('.myagent/skills')).toEqual({ ok: true, path: '.myagent/skills' });
    expect(check(join('tools', 'nested', 'skills'), disk(['tools']))).toEqual({ ok: true, path: 'tools/nested/skills' });
    expect(check('./x/../.myagent/skills/')).toEqual({ ok: true, path: '.myagent/skills' });
  });

  it('accepts an absolute path that leads inside the project', () => {
    expect(check(at('tools', 'skills'))).toEqual({ ok: true, path: 'tools/skills' });
  });

  it('accepts a folder that only contains an agent folder', () => {
    expect(check('.trae', disk(['.trae/skills']))).toEqual({ ok: true, path: '.trae' });
    expect(check('.claude')).toEqual({ ok: true, path: '.claude' });
  });

  it('refuses a folder outside the project, however it gets there', () => {
    const elsewhere = resolve('/elsewhere');
    const real = disk([], { extra: [elsewhere], links: { [at('out')]: elsewhere } });
    for (const given of ['../x', '..', elsewhere, 'out', 'out/skills'])
      expect(check(given, real)).toEqual({ ok: false, reason: 'outside' });
  });

  it('accepts a folder reached through a link when the project root is itself a link', () => {
    const realRoot = resolve('/real/proj');
    const real = disk([], { extra: [realRoot], links: { [ROOT]: realRoot } });
    expect(check(join(realRoot, 'tools'), real)).toEqual({ ok: true, path: 'tools' });
    expect(check('tools', real)).toEqual({ ok: true, path: 'tools' });
  });

  it('refuses a folder that is, contains or lies inside one steno owns, naming the first it collides with', () => {
    const reserved = (given: string, collides: string, config = DEFAULT_CONFIG) =>
      expect(check(given, disk(), config)).toEqual({ ok: false, reason: 'reserved', collides });
    reserved('.agents/skills', '.agents/skills');
    reserved('.agents', '.agents/skills');
    reserved('.agents/skills/mine', '.agents/skills');
    reserved('.', '.agents/skills');
    reserved(ROOT, '.agents/skills');
    reserved('.steno', '.steno');
    reserved('.steno/specs', '.steno');
    reserved('.steno/skills', '.steno');
    const moved = { specsDir: 'docs/specs', steeringDir: '.kiro/steering' };
    reserved('docs/specs', 'docs/specs', moved);
    reserved('docs', 'docs/specs', moved);
    reserved('docs/specs/x', 'docs/specs', moved);
    reserved('.kiro/steering/skills', '.kiro/steering', moved);
    reserved('.kiro', '.kiro/steering', moved);
  });

  it('refuses a sub-agent folder and anything inside it, but not the folder around it', () => {
    expect(check('.claude/agents')).toEqual({ ok: false, reason: 'reserved', collides: '.claude/agents' });
    expect(check('.claude/agents/skills')).toEqual({ ok: false, reason: 'reserved', collides: '.claude/agents' });
    expect(check('.claude').ok).toBe(true);
  });

  it("refuses an agent's skills folder and anything inside it, naming the agent's key", () => {
    expect(check('.trae/skills')).toEqual({ ok: false, reason: 'agent', collides: 'trae' });
    expect(check('.trae/skills/mine')).toEqual({ ok: false, reason: 'agent', collides: 'trae', inside: true });
    for (const a of AGENTS.filter(a => !a.native)) expect(check(a.skillsDir)).toEqual({ ok: false, reason: 'agent', collides: a.key });
  });

  it('tries outside first, then the folders steno owns, then the agents', () => {
    const elsewhere = resolve('/elsewhere');
    const outside = disk([], { extra: [elsewhere], links: { [at('.trae')]: elsewhere } });
    expect(check('.trae/skills', outside)).toEqual({ ok: false, reason: 'outside' });
    const config = { specsDir: '.kiro/skills/specs', steeringDir: '.steno/steering' };
    expect(check('.kiro/skills', disk(), config)).toEqual({ ok: false, reason: 'reserved', collides: '.kiro/skills/specs' });
  });

  it('gives two spellings of one folder the same answer', () => {
    const real = disk(['.trae/skills', 'Tools/skills'], { foldCase: true, links: { [at('alias')]: at('.trae', 'skills'), [at('t')]: at('Tools') } });
    const same = (a: string, b: string, expected: SkillsDirCheck) => { expect(check(a, real)).toEqual(expected); expect(check(b, real)).toEqual(expected); };
    same('.trae/skills', 'alias', { ok: false, reason: 'agent', collides: 'trae' });
    same('.TRAE/Skills/mine', 'alias/mine', { ok: false, reason: 'agent', collides: 'trae', inside: true });
    same('tools/SKILLS', 't/skills', { ok: true, path: 'Tools/skills' });
    same('.Agents', at('.AGENTS'), { ok: false, reason: 'reserved', collides: '.agents/skills' });
  });

  it('ignores letter case in the part of a path that does not exist yet, on a disk that keeps case apart too', () => {
    expect(check('.Trae/skills')).toEqual({ ok: false, reason: 'agent', collides: 'trae' });
    expect(check('.Trae/Skills/mine', disk(['.Trae']))).toEqual({ ok: false, reason: 'agent', collides: 'trae', inside: true });
    expect(check('.AGENTS')).toEqual({ ok: false, reason: 'reserved', collides: '.agents/skills' });
    expect(check('.MyAgent/Skills')).toEqual({ ok: true, path: '.MyAgent/Skills' });
  });

  it('keeps two existing folders apart when the disk holds both spellings', () => {
    const real = disk(['.trae/skills', '.Trae/skills']);
    expect(check('.Trae/skills', real)).toEqual({ ok: true, path: '.Trae/skills' });
    expect(check('.trae/skills', real)).toEqual({ ok: false, reason: 'agent', collides: 'trae' });
  });
});

describe('sameFolder', () => {
  it('matches two spellings of one folder: through a link, or by letter case where nothing exists yet', () => {
    const real = disk(['tools/skills'], { links: { [at('alias')]: at('tools') } });
    expect(sameFolder(ROOT, 'tools/skills', 'alias/skills', real)).toBe(true);
    expect(sameFolder(ROOT, 'tools/skills', at('tools', 'skills'), real)).toBe(true);
    expect(sameFolder(ROOT, '.myagent/skills', '.MyAgent/Skills', real)).toBe(true);
    expect(sameFolder(ROOT, 'tools/new', 'alias/NEW', real)).toBe(true);
  });

  it('tells different folders apart, including one inside the other', () => {
    const real = disk(['tools/skills', 'Tools/skills']);
    expect(sameFolder(ROOT, 'tools/skills', 'Tools/skills', real)).toBe(false);
    expect(sameFolder(ROOT, 'tools', 'tools/skills', real)).toBe(false);
    expect(sameFolder(ROOT, 'a/skills', 'b/skills', real)).toBe(false);
  });
});

describe('refusal texts', () => {
  const refused = (given: string) => { const c = check(given); if (c.ok) throw new Error(`${given} was accepted`); return c; };

  it('says why, in words that follow the path', () => {
    expect(skillsDirReason(refused('../x'))).toBe('is outside the project');
    expect(skillsDirReason(refused('.agents'))).toBe('collides with .agents/skills');
    expect(skillsDirReason(refused('.trae/skills'))).toBe('is the skills folder of trae');
    expect(skillsDirReason(refused('.trae/skills/mine'))).toBe('is inside the skills folder of trae');
  });

  it('names the option and the folder as typed, and points at --agent for a known agent', () => {
    expect(skillsDirRefusal('../x', refused('../x'))).toBe('--skills-dir ../x is outside the project');
    expect(skillsDirRefusal('.agents', refused('.agents'))).toBe('--skills-dir .agents collides with .agents/skills');
    expect(skillsDirRefusal('.', refused('.'))).toBe('--skills-dir . collides with .agents/skills');
    expect(skillsDirRefusal('.trae/skills', refused('.trae/skills'))).toBe('--skills-dir .trae/skills is the skills folder of trae; use --agent trae');
    expect(skillsDirRefusal('.trae/skills/mine', refused('.trae/skills/mine'))).toBe('--skills-dir .trae/skills/mine is inside the skills folder of trae; use --agent trae');
  });
});

describe('usableSkillsDirs', () => {
  const usable = (recorded: string[], real: RealPath = disk()) => usableSkillsDirs(ROOT, recorded, DEFAULT_CONFIG, real);

  it('gives nothing for an empty list', () => {
    expect(usable([])).toEqual({ usable: [], refused: [] });
  });

  it('lists each folder once under its first spelling, as the checked path', () => {
    const real = disk(['Tools/skills'], { foldCase: true, links: { [at('alias')]: at('Tools') } });
    expect(usable(['.myagent/skills', 'tools/skills', '.MyAgent/Skills', 'alias/skills', at('other')], real))
      .toEqual({ usable: ['.myagent/skills', 'Tools/skills', 'other'], refused: [] });
  });

  it('reports an entry that no longer passes with the spelling recorded and the reason, and keeps the rest', () => {
    expect(usable(['../x', '.myagent/skills', '.Trae/skills/mine', '.agents'])).toEqual({
      usable: ['.myagent/skills'],
      refused: [
        { path: '../x', why: 'is outside the project' },
        { path: '.Trae/skills/mine', why: 'is inside the skills folder of trae' },
        { path: '.agents', why: 'collides with .agents/skills' },
      ],
    });
  });

  it('writes nothing: no folder is created and the configuration stays as it was', () => {
    const root = mkdtempSync(join(tmpdir(), 'steno-dirs-'));
    mkdirSync(join(root, '.steno'));
    const text = 'skillsDirs: [.myagent/skills, ../x, .myagent/skills]\n';
    writeFileSync(join(root, '.steno', 'config.yaml'), text);
    expect(usableSkillsDirs(root, ['.myagent/skills', '../x', '.myagent/skills'], DEFAULT_CONFIG))
      .toEqual({ usable: ['.myagent/skills'], refused: [{ path: '../x', why: 'is outside the project' }] });
    expect(readdirSync(root, { recursive: true }).map(String).sort()).toEqual(['.steno', join('.steno', 'config.yaml')]);
    expect(readFileSync(join(root, '.steno', 'config.yaml'), 'utf8')).toBe(text);
  });
});
