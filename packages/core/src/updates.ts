import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { agentByKey } from './agents.js';
import { readConfig } from './config.js';
import type { UpdateFinding } from './contract.js';
import { fingerprint, readStamp, STENO_SKILL_PREFIX, type SkillsStamp } from './skills.js';

/**
 * Everything the update notices depend on, already read from disk, so `updateFindings` stays pure.
 * `shipped` and `installed` map a skill folder name to its fingerprint; `agentFolders` lists the copied
 * agent folders with the skills that differ from the main folder's; `missing` lists agent folders not there.
 */
export interface UpdateInputs {
  version: string; latest?: string; stamp?: SkillsStamp; shipped: Record<string, string>;
  installed: Record<string, string | undefined>; agentFolders: { folder: string; differs: string[] }[]; missing: string[];
}

const NPM_INSTALL = 'npm install -g steno-spec';
const STENO_UPDATE = 'steno update';

/** Only plain `major.minor.patch` counts; a prerelease or a corrupt value is undefined, so it never claims to be newer. */
function parse(v: string | undefined): number[] | undefined {
  const m = v === undefined ? null : /^(\d+)\.(\d+)\.(\d+)$/.exec(v);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : undefined;
}

/** Negative when `a` is older than `b`, undefined when either does not parse. */
export function compareVersions(a: string | undefined, b: string | undefined): number | undefined {
  const x = parse(a), y = parse(b);
  if (!x || !y) return undefined;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

/**
 * The update notices for one project, in a fixed order: a newer release, then the project's skills, then each
 * agent folder. "Out of date" compares what the stamp recorded with what this CLI ships, never the installed
 * files with the stamp, so a user's own edit to a skill is not reported as an outdated skill.
 */
export function updateFindings(i: UpdateInputs): UpdateFinding[] {
  const out: UpdateFinding[] = [];
  if ((compareVersions(i.latest, i.version) ?? 0) > 0)
    out.push({ kind: 'newer-release', message: `steno ${i.latest} is out (you have ${i.version}): ${NPM_INSTALL}`, command: NPM_INSTALL, current: i.version, latest: i.latest });

  const stamp = i.stamp;
  if (stamp && (compareVersions(stamp.version, i.version) ?? 0) > 0) {
    out.push({ kind: 'cli-older-than-skills', message: `your steno is older than this project's skills: ${NPM_INSTALL}`, command: NPM_INSTALL, current: i.version, latest: stamp.version });
  } else if (!stamp || (stamp.version !== i.version && (compareVersions(stamp.version, i.version) ?? -1) < 0)) {
    // An unparseable stamp version counts as older, so a corrupt stamp still lets changed skills be found.
    const have = stamp ? stamp.skills : i.installed;
    const skills = Object.keys(i.shipped).filter(n => have[n] !== i.shipped[n]).sort();
    if (skills.length)
      out.push({ kind: 'skills-outdated', message: `steno skills are out of date (${skills.join(', ')}): ${STENO_UPDATE}`, command: STENO_UPDATE, skills });
  }

  // A plain update refuses while any skill in the main folder is edited, even one this folder matches,
  // so naming it here would send the user straight into that refusal.
  const edited = Object.keys(i.shipped).sort().filter(n => !!stamp && stamp.skills[n] !== undefined && i.installed[n] !== undefined && i.installed[n] !== stamp.skills[n]);
  for (const { folder, differs } of i.agentFolders) {
    if (!differs.length) continue;
    const skills = [...differs].sort();
    const head = `steno skills in ${folder} differ from .agents/skills (${skills.join(', ')})`;
    out.push(edited.length
      ? { kind: 'agent-folder-differs', message: `${head}; ${edited.join(', ')} edited in .agents/skills, which ${STENO_UPDATE} --force overwrites`, command: `${STENO_UPDATE} --force`, folder, skills }
      : { kind: 'agent-folder-differs', message: `${head}: ${STENO_UPDATE}`, command: STENO_UPDATE, folder, skills });
  }
  return out;
}

/**
 * Read everything `updateFindings` and `planUpdate` need from the project at `root` and the shipped skills in `src`.
 * Native agents read the main folder itself, so they have no folder of their own to compare or to be missing.
 * An agent folder that is absent or holds no steno skill is `missing`. Every other agent folder is compared skill by skill:
 * a link is fingerprinted through to its target, so it matches, while a deleted link or a real folder left where a link
 * should be differs, and the refresh puts the link back.
 * A sub-agent folder only counts as missing when `src` ships reviewers to put in it, or a project with no
 * reviewers to install would never read as up to date.
 */
export function loadUpdateInputs(root: string, src: string, version: string, latest?: string): UpdateInputs {
  const { config } = readConfig(root);
  const main = join(root, '.agents', 'skills');
  const shipped: Record<string, string> = {};
  const installed: Record<string, string | undefined> = {};
  for (const name of readdirSync(src).sort()) {
    const f = fingerprint(join(src, name));
    if (f === undefined) continue;
    shipped[name] = f;
    installed[name] = fingerprint(join(main, name));
  }
  const reviewers = join(src, 'steno-review', 'reviewers');
  const shipsReviewers = existsSync(reviewers) && readdirSync(reviewers).some(f => f.endsWith('.md'));

  const agentFolders: UpdateInputs['agentFolders'] = [];
  const missing: string[] = [];
  for (const key of new Set(config.agents)) {
    const a = agentByKey(key);
    if (!a || a.native) continue;
    const dir = join(root, a.skillsDir);
    // A folder holding only the user's own skills has none of steno's yet, so it needs them installed as much as an absent one.
    if (!isDir(dir) || !readdirSync(dir).some(n => n.startsWith(STENO_SKILL_PREFIX))) missing.push(a.skillsDir);
    else agentFolders.push({ folder: a.skillsDir, differs: Object.keys(shipped).filter(n => fingerprint(join(dir, n)) !== installed[n]) });
    if (a.subagentsDir && shipsReviewers && !isDir(join(root, a.subagentsDir))) missing.push(a.subagentsDir);
  }
  const stamp = readStamp(root);
  return { version, ...(latest !== undefined ? { latest } : {}), ...(stamp ? { stamp } : {}), shipped, installed, agentFolders, missing };
}

function isDir(p: string): boolean { try { return statSync(p).isDirectory(); } catch { return false; } }
