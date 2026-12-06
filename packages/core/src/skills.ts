import { createHash } from 'node:crypto';
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { agentByKey, linkOrCopy, reviewerAgent, REVIEWER_AGENT_PREFIX, type AgentTarget } from './agents.js';
import type { Diagnostic } from './contract.js';
import { compareVersions, type UpdateInputs } from './updates.js';

/**
 * The stamp sits in `.agents/skills/` beside the skills it describes, so a copy or a commit of that folder
 * carries it along and it never describes skills it did not travel with.
 */
export const STAMP_FILE = '.steno-stamp';
export interface SkillsStamp { version: string; skills: Record<string, string> }

export function stampPath(root: string): string { return join(root, '.agents', 'skills', STAMP_FILE); }

/**
 * SHA-256 of every file under `dir`, in sorted path order, each hashed as its path, a NUL and its content.
 * Paths use `/` and CRLF becomes LF, so a Windows checkout with `autocrlf` matches the shipped copy.
 * Sorting by code unit, not locale, keeps the order the same on every machine. Undefined when `dir` is missing.
 */
export function fingerprint(dir: string): string | undefined {
  if (!isDir(dir)) return undefined;
  const files: string[] = [];
  // statSync follows links, so a skill folder reached through a symlink is walked like a real one.
  const walk = (rel: string): void => {
    for (const name of readdirSync(join(dir, rel))) {
      const r = rel ? `${rel}/${name}` : name;
      if (isDir(join(dir, r))) walk(r); else files.push(r);
    }
  };
  walk('');
  const hash = createHash('sha256');
  for (const f of files.sort()) {
    hash.update(f); hash.update('\0');
    hash.update(readFileSync(join(dir, f), 'utf8').replace(/\r\n/g, '\n'));
  }
  return hash.digest('hex');
}

/** Missing, not JSON, or without a `version` string: undefined, which every caller reads as an older version. */
export function readStamp(root: string): SkillsStamp | undefined {
  try {
    const raw = JSON.parse(readFileSync(stampPath(root), 'utf8')) as Partial<SkillsStamp> | null;
    if (!raw || typeof raw.version !== 'string') return undefined;
    const skills: Record<string, string> = {};
    if (raw.skills && typeof raw.skills === 'object' && !Array.isArray(raw.skills))
      for (const [k, v] of Object.entries(raw.skills)) if (typeof v === 'string') skills[k] = v;
    return { version: raw.version, skills };
  } catch { return undefined; }
}

/** Keys are sorted so a committed stamp only shows a diff when a skill actually changed. */
export function writeStamp(root: string, stamp: SkillsStamp): void {
  const p = stampPath(root);
  mkdirSync(dirname(p), { recursive: true });
  const skills = Object.fromEntries(Object.keys(stamp.skills).sort().map(k => [k, stamp.skills[k]]));
  writeFileSync(p, JSON.stringify({ version: stamp.version, skills }, null, 2) + '\n');
}

export type InstallMode = 'link' | 'copy';
export interface InstallResult { skills: string[]; agents: Record<string, string>; reviewers: Record<string, string[]>; copiedFallback: boolean }

/**
 * Put the shipped skills from `src` in `.agents/skills/`, link or copy them into each agent's skills folder,
 * write the reviewer sub-agents, then the stamp. It writes nowhere else: `.steno/` and `AGENTS.md` are the
 * caller's, so a refresh of the skills can never touch a project's config, specs or steering.
 * Folders in `.agents/skills/` that steno does not ship are left alone.
 */
export function installSkills(root: string, src: string, agents: string[], mode: (agent: AgentTarget) => InstallMode, version: string): InstallResult {
  const canonical = join(root, '.agents', 'skills');
  mkdirSync(canonical, { recursive: true });
  const skills: string[] = [];
  for (const name of readdirSync(src)) {
    const dst = join(canonical, name);
    rmSync(dst, { recursive: true, force: true });
    cpSync(join(src, name), dst, { recursive: true });
    skills.push(name);
  }

  const linked: Record<string, string> = {};
  let copiedFallback = false;
  for (const k of agents) {
    const a = agentByKey(k)!;
    if (a.native) { linked[k] = canonical; continue; }
    const dir = join(root, a.skillsDir);
    mkdirSync(dir, { recursive: true });
    // Once symlinks are refused (Windows without Developer Mode), every later skill and agent is copied too.
    let copy = copiedFallback || mode(a) === 'copy';
    for (const name of skills) {
      const dst = join(dir, name);
      if (existsSync(dst) || isLink(dst)) rmSync(dst, { recursive: true, force: true });
      if (linkOrCopy(relative(dir, join(canonical, name)), dst, copy) === 'copy' && !copy) { copy = true; copiedFallback = true; }
    }
    linked[k] = dir;
  }

  // Reviewers are registered only for agents whose sub-agent format is known.
  const reviewersSrc = join(src, 'steno-review', 'reviewers');
  const personas = existsSync(reviewersSrc) ? readdirSync(reviewersSrc).filter(f => f.endsWith('.md')).sort() : [];
  const reviewers: Record<string, string[]> = {};
  for (const k of agents) {
    const a = agentByKey(k)!;
    if (!a.subagentsDir || !personas.length) continue;
    const dir = join(root, a.subagentsDir);
    mkdirSync(dir, { recursive: true });
    for (const f of readdirSync(dir)) if (f.startsWith(REVIEWER_AGENT_PREFIX) && f.endsWith('.md')) rmSync(join(dir, f));
    reviewers[k] = personas.map(f => {
      const agent = reviewerAgent(f.replace(/\.md$/, ''), readFileSync(join(reviewersSrc, f), 'utf8'));
      writeFileSync(join(dir, agent.file), agent.content);
      return agent.file.replace(/\.md$/, '');
    });
  }

  const prints: Record<string, string> = {};
  for (const name of skills) { const f = fingerprint(join(src, name)); if (f) prints[name] = f; }
  writeStamp(root, { version, skills: prints });
  return { skills, agents: linked, reviewers, copiedFallback };
}

/**
 * How an agent's skills are installed now, so a refresh keeps it that way. The agent's skills folder is always
 * a real folder that may hold the user's own skills, so only steno's entries in it count: all real folders → copy,
 * otherwise (some linked, or none there yet) → link. A native agent reads the main folder and is always 'link'.
 */
export function currentMode(root: string, agent: AgentTarget): InstallMode {
  if (agent.native) return 'link';
  const dir = join(root, agent.skillsDir);
  let names: string[];
  try { names = readdirSync(dir).filter(n => n.startsWith(STENO_SKILL_PREFIX)); } catch { return 'link'; }
  return names.length && names.every(n => !isLink(join(dir, n))) ? 'copy' : 'link';
}

export type UpdatePlan =
  | { refuse: { reason: 'cli-older' | 'edited-skills'; findings: Diagnostic[] } }
  | { upToDate: true; restamp: boolean }
  | { install: true };

/**
 * What `steno update` should do, decided before any file changes. Only the main folder is checked for edits:
 * a copied agent folder is a copy of the main one and is overwritten from it. A skill missing from the main
 * folder or from the stamp is not an edit, so it is simply installed. With no stamp there is nothing to tell an
 * edit from an old version by, so everything is overwritten.
 */
export function planUpdate(i: UpdateInputs, opts: { force: boolean }): UpdatePlan {
  const stamp = i.stamp;
  if (stamp && !opts.force && (compareVersions(stamp.version, i.version) ?? 0) > 0) return { refuse: { reason: 'cli-older', findings: [] } };
  const names = Object.keys(i.shipped).sort();
  // --force skips this, so it also restores what no fingerprint covers, such as an edited reviewer definition.
  if (!opts.force && names.every(n => i.installed[n] === i.shipped[n]) && i.agentFolders.every(f => !f.differs.length) && !i.missing.length)
    return { upToDate: true, restamp: !stamp || stamp.version !== i.version || names.some(n => stamp.skills[n] !== i.shipped[n]) };
  if (stamp && !opts.force) {
    const edited = names.filter(n => i.installed[n] !== undefined && stamp.skills[n] !== undefined && i.installed[n] !== stamp.skills[n]);
    if (edited.length) return { refuse: { reason: 'edited-skills', findings: edited.map(n => ({
      file: `.agents/skills/${n}`, line: 1, severity: 'error' as const, rule: 'skills/edited',
      message: `${n} was changed since steno installed it; steno update --force overwrites it`,
    })) } };
  }
  return { install: true };
}

/** Every skill steno ships is named `steno-*`; anything else in an agent's folder belongs to the user. */
export const STENO_SKILL_PREFIX = 'steno-';

function isLink(p: string): boolean { try { return lstatSync(p).isSymbolicLink(); } catch { return false; } }
function isDir(p: string): boolean { try { return statSync(p).isDirectory(); } catch { return false; } }
