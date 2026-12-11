import { realpathSync } from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { AGENTS } from './agents.js';
import type { Config } from './config.js';

/** The real path of a path that exists, links followed; throws when it does not exist. That throw is the only existence probe used here. */
export type RealPath = (existing: string) => string;

/**
 * Whether a folder may hold steno's skills. `path` is relative to the project with `/` separators. `collides` is the
 * reserved folder matched, or the agent's key; `inside` says the folder lies below that agent's skills folder rather than being it.
 */
export type SkillsDirCheck =
  | { ok: true; path: string }
  | { ok: false; reason: 'outside' | 'agent' | 'reserved'; collides?: string; inside?: true };
export type SkillsDirRefused = Extract<SkillsDirCheck, { ok: false }>;
/** The configured folders a skills folder must stay clear of. */
export type ReservedDirs = Pick<Config, 'specsDir' | 'steeringDir'>;

// `native` returns the on-disk letter case on macOS and Windows, so two spellings of one existing folder come back as one.
const onDisk: RealPath = p => realpathSync.native(p);

/** A real path as segments. The first `exact` of them exist on disk; the rest were appended as given. */
interface Target { segs: string[]; exact: number }

/** Walk up from `p` to the nearest folder that exists: its real path, and the segments below it that do not exist yet. */
function locate(p: string, real: RealPath): { base: string; rest: string[] } {
  const rest: string[] = [];
  let dir = resolve(p);
  for (;;) {
    try { return { base: real(dir), rest }; } catch { /* not there: try its parent */ }
    const up = dirname(dir);
    if (up === dir) return { base: dir, rest };
    rest.unshift(basename(dir));
    dir = up;
  }
}

function target(p: string, real: RealPath): Target {
  const { base, rest } = locate(p, real);
  const segs = base.split(sep).filter(Boolean);
  return { segs: [...segs, ...rest], exact: segs.length };
}

/**
 * True when `a` is `b` or lies inside it. A segment that exists in both is compared exactly. From the first segment either
 * one lacks on disk, letter case is ignored on every platform: a folder not created yet may land on a file system that
 * folds case, so `.Trae/skills` must already count as `.trae/skills`.
 */
function within(a: Target, b: Target): boolean {
  if (b.segs.length > a.segs.length) return false;
  const exact = Math.min(a.exact, b.exact);
  return b.segs.every((s, i) => (i < exact ? s === a.segs[i] : s.toLowerCase() === a.segs[i].toLowerCase()));
}

/** Where `p` really is: the real path of its nearest existing parent plus the segments below it. Creates nothing. */
export function realTarget(p: string, real: RealPath = onDisk): string {
  const { base, rest } = locate(p, real);
  return join(base, ...rest);
}

/** Whether two paths, each read from the project root, are one folder once links and letter case are accounted for. */
export function sameFolder(root: string, a: string, b: string, real: RealPath = onDisk): boolean {
  const ta = target(resolve(root, a), real), tb = target(resolve(root, b), real);
  return ta.segs.length === tb.segs.length && within(ta, tb);
}

/**
 * Decide whether `given` (relative to the project, or absolute) may hold the skills, and under which path it is recorded.
 * Reads the file system only through `real` and writes nothing, so it can run before anything is created.
 */
export function checkSkillsDir(root: string, given: string, config: ReservedDirs, real: RealPath = onDisk): SkillsDirCheck {
  const base = target(root, real), t = target(resolve(root, given), real);
  const at = (dir: string) => target(resolve(root, dir), real);
  if (!within(t, base)) return { ok: false, reason: 'outside' };
  // Folders steno owns: the skills must not replace them, sit in them, or swallow them.
  for (const dir of ['.agents/skills', '.steno', config.specsDir, config.steeringDir]) {
    const r = at(dir);
    if (within(t, r) || within(r, t)) return { ok: false, reason: 'reserved', collides: dir };
  }
  // A sub-agent folder holds another kind of file, so skills may sit beside it but not in it.
  for (const a of AGENTS) if (a.subagentsDir && within(t, at(a.subagentsDir))) return { ok: false, reason: 'reserved', collides: a.subagentsDir };
  for (const a of AGENTS) {
    if (a.native) continue;
    const r = at(a.skillsDir);
    if (within(t, r)) return { ok: false, reason: 'agent', collides: a.key, ...(t.segs.length > r.segs.length ? { inside: true as const } : {}) };
  }
  return { ok: true, path: t.segs.slice(base.segs.length).join('/') };
}

/** Why a folder was refused, worded to follow the folder's path in a sentence. */
export function skillsDirReason(check: SkillsDirRefused): string {
  if (check.reason === 'outside') return 'is outside the project';
  if (check.reason === 'reserved') return `collides with ${check.collides}`;
  return `${check.inside ? 'is inside' : 'is'} the skills folder of ${check.collides}`;
}

/** The message `steno init` fails with for a refused `--skills-dir`, pointing at `--agent` when the folder belongs to a known agent. */
export function skillsDirRefusal(given: string, check: SkillsDirRefused): string {
  return `--skills-dir ${given} ${skillsDirReason(check)}${check.reason === 'agent' ? `; use --agent ${check.collides}` : ''}`;
}

/**
 * The recorded folders steno manages now: each entry that still passes the check, under its checked path, one per
 * folder with the first spelling winning. An entry that no longer passes is reported with the spelling recorded and
 * the reason. The configuration is never rewritten here, so a refused entry stays for the user to fix.
 */
export function usableSkillsDirs(root: string, recorded: string[], config: ReservedDirs, real: RealPath = onDisk): { usable: string[]; refused: { path: string; why: string }[] } {
  const usable: string[] = [], refused: { path: string; why: string }[] = [];
  for (const entry of recorded) {
    const check = checkSkillsDir(root, entry, config, real);
    if (!check.ok) refused.push({ path: entry, why: skillsDirReason(check) });
    else if (!usable.some(u => sameFolder(root, u, check.path, real))) usable.push(check.path);
  }
  return { usable, refused };
}
