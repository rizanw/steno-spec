import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { agentByKey, REVIEWER_AGENT_PREFIX } from './agents.js';
import { readConfig } from './config.js';
import type { UpdateFinding } from './contract.js';
import { RELEASED_SKILLS } from './released-skills.js';
import { fingerprint, readsMainFolder, readStamp, STENO_SKILL_PREFIX, type SkillsStamp } from './skills.js';

/**
 * Everything the update notices depend on, already read from disk, so `updateFindings` stays pure.
 * `shipped` and `installed` map a skill folder name to its fingerprint; `agentFolders` lists the copied
 * agent folders with the skills that differ from the main folder's; `missing` lists agent folders not there;
 * `unknownAgents` lists the config's agent keys this steno has no entry for, which nothing installs.
 */
export interface UpdateInputs {
  version: string; latest?: string; stamp?: SkillsStamp; shipped: Record<string, string>;
  installed: Record<string, string | undefined>; agentFolders: AgentFolder[]; missing: string[]; unknownAgents: string[];
}
/** A copied agent folder: the skills that differ from the main folder's, and the folder's own fingerprint of each of them. */
export interface AgentFolder { folder: string; differs: string[]; prints: Record<string, string | undefined> }

const NPM_INSTALL = 'npm install -g steno-spec';
const STENO_UPDATE = 'steno update';

const SEMVER = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z.-]+)?$/;
function parse(v: string | undefined): { core: number[]; pre: string[] } | undefined {
  const m = v === undefined ? null : SEMVER.exec(v);
  return m ? { core: [Number(m[1]), Number(m[2]), Number(m[3])], pre: m[4] ? m[4].split('.') : [] } : undefined;
}

/** Whether `v` is a version `compareVersions` can order. */
export const isVersion = (v: string | undefined): boolean => parse(v) !== undefined;

/**
 * Negative when `a` is older than `b`, undefined when either does not parse. Prereleases order as semver says:
 * `0.5.0-rc.1` is newer than `0.4.0` and older than `0.5.0`, so a release candidate's skills are not taken for old ones.
 */
export function compareVersions(a: string | undefined, b: string | undefined): number | undefined {
  const x = parse(a), y = parse(b);
  if (!x || !y) return undefined;
  for (let i = 0; i < 3; i++) if (x.core[i] !== y.core[i]) return x.core[i] - y.core[i];
  if (!x.pre.length || !y.pre.length) return y.pre.length - x.pre.length;
  for (let i = 0; i < Math.min(x.pre.length, y.pre.length); i++) {
    const [p, q] = [x.pre[i], y.pre[i]];
    if (p === q) continue;
    const [pn, qn] = [/^\d+$/.test(p), /^\d+$/.test(q)];
    if (pn && qn) return Number(p) - Number(q);
    if (pn !== qn) return pn ? -1 : 1;
    return p < q ? -1 : 1;
  }
  return x.pre.length - y.pre.length;
}

/**
 * The skills in `prints` (name → fingerprint) that steno did not install as they are now, so overwriting them would
 * lose the user's work. A copy of this steno's, the stamped or any released version is steno's own. With a stamp, a
 * skill it does not record was not put there by the steno that stamped, so it is not counted as an edit either.
 */
export function editedSkills(i: UpdateInputs, prints: Record<string, string | undefined>): string[] {
  return Object.keys(i.shipped).sort().filter(n => {
    const f = prints[n];
    if (f === undefined || f === i.shipped[n] || RELEASED_SKILLS[n]?.includes(f)) return false;
    return i.stamp ? i.stamp.skills[n] !== undefined && f !== i.stamp.skills[n] : true;
  });
}

/**
 * The update notices for one project, in a fixed order: a newer release, then the project's skills, then each
 * agent folder. "Out of date" compares what the stamp recorded with what this CLI ships, never the installed
 * files with the stamp, so a user's own edit to a skill is not reported as an outdated skill. A skill or folder that
 * is gone is reported, though, since `steno update` puts it back: a check that stayed quiet would disagree with it.
 */
export function updateFindings(i: UpdateInputs): UpdateFinding[] {
  const out: UpdateFinding[] = [];
  if ((compareVersions(i.latest, i.version) ?? 0) > 0)
    out.push({ kind: 'newer-release', message: `steno ${i.latest} is out (you have ${i.version}): ${NPM_INSTALL}`, command: NPM_INSTALL, current: i.version, latest: i.latest });

  const stamp = i.stamp;
  // With a stamp, a plain update refuses while any skill it would overwrite is edited, here or in the main folder,
  // so pointing at plain `steno update` would send the user straight into that refusal. Without one it keeps them aside.
  const mainEdited = stamp ? editedSkills(i, i.installed) : [];
  const inMain = mainEdited.length ? `${mainEdited.join(', ')} edited in .agents/skills` : '';
  if (stamp && (compareVersions(stamp.version, i.version) ?? 0) > 0) {
    out.push({ kind: 'cli-older-than-skills', message: `your steno is older than this project's skills: ${NPM_INSTALL}`, command: NPM_INSTALL, current: i.version, latest: stamp.version });
  } else {
    // The fingerprints decide, not the version: a dev build or a re-published prerelease can keep the version while its
    // skills change, and an unparseable stamp version still lets changed skills be found.
    const have = stamp ? stamp.skills : i.installed;
    const skills = Object.keys(i.shipped).filter(n => have[n] !== i.shipped[n] || i.installed[n] === undefined).sort();
    const head = `steno skills are out of date (${skills.join(', ')})`;
    if (skills.length)
      out.push(inMain
        ? { kind: 'skills-outdated', message: `${head}; ${inMain}, which ${STENO_UPDATE} --force overwrites`, command: `${STENO_UPDATE} --force`, skills }
        : { kind: 'skills-outdated', message: `${head}: ${STENO_UPDATE}`, command: STENO_UPDATE, skills });
  }

  for (const { folder, differs, prints } of i.agentFolders) {
    if (!differs.length) continue;
    const skills = [...differs].sort();
    const head = `steno skills in ${folder} differ from .agents/skills (${skills.join(', ')})`;
    const own = stamp ? editedSkills(i, prints) : [];
    const edits = [...(inMain ? [inMain] : []), ...(own.length ? [`${own.join(', ')} edited in ${folder}`] : [])];
    out.push(edits.length
      ? { kind: 'agent-folder-differs', message: `${head}; ${edits.join('; ')}, which ${STENO_UPDATE} --force overwrites`, command: `${STENO_UPDATE} --force`, folder, skills }
      : { kind: 'agent-folder-differs', message: `${head}: ${STENO_UPDATE}`, command: STENO_UPDATE, folder, skills });
  }
  // A folder steno fills is absent or lacks some of steno's files. The refresh reinstalls it, but it also overwrites
  // what is edited in the main folder, so the command is the one that plan would accept.
  for (const folder of i.missing) {
    const skills = folder.endsWith('/skills') ? Object.keys(i.shipped).sort() : [];
    const head = `steno's files are missing from ${folder}`;
    out.push(inMain
      ? { kind: 'agent-folder-differs', message: `${head}; ${inMain}, which ${STENO_UPDATE} --force overwrites`, command: `${STENO_UPDATE} --force`, folder, skills }
      : { kind: 'agent-folder-differs', message: `${head}: ${STENO_UPDATE}`, command: STENO_UPDATE, folder, skills });
  }

  // Likely written by a newer steno that knows more agents, or a typo; either way nothing is installed for them.
  const unknown = i.unknownAgents;
  if (unknown.length)
    out.push({ kind: 'unknown-agent', message: `this steno does not know the agent${unknown.length === 1 ? '' : 's'} ${unknown.join(', ')} in .steno/config.yaml, so ${unknown.length === 1 ? 'it gets' : 'they get'} no skills: ${NPM_INSTALL}, or fix the name`, command: NPM_INSTALL, agents: unknown });
  return out;
}

/**
 * Read everything `updateFindings` and `planUpdate` need from the project at `root` and the shipped skills in `src`.
 * Native agents read the main folder itself, so they have no folder of their own to compare or to be missing.
 * An agent folder that is absent or holds no steno skill is `missing`. Every other agent folder is compared skill by skill:
 * a link is fingerprinted through to its target, so it matches, while a deleted link or a real folder of other content
 * differs, and the refresh puts the link back. A real folder whose content matches the main one is left alone.
 * A sub-agent folder is missing when any reviewer `src` ships has no definition in it. With no reviewers shipped it
 * never is, or a project with no reviewers to install would never read as up to date.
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
  const reviewerFiles = existsSync(reviewers) ? readdirSync(reviewers).filter(f => f.endsWith('.md')).map(f => `${REVIEWER_AGENT_PREFIX}${f}`) : [];

  const agentFolders: AgentFolder[] = [];
  const missing: string[] = [];
  const unknownAgents: string[] = [];
  for (const key of new Set(config.agents)) {
    const a = agentByKey(key);
    if (!a) { unknownAgents.push(key); continue; }
    if (a.native) continue;
    const dir = join(root, a.skillsDir);
    // A link to the main folder was compared above. A folder holding only the user's own skills has none of steno's
    // yet, so it needs them installed as much as an absent one.
    if (readsMainFolder(root, a)) { /* nothing more to compare */ }
    else if (!isDir(dir) || !readdirSync(dir).some(n => n.startsWith(STENO_SKILL_PREFIX))) missing.push(a.skillsDir);
    else {
      const prints: Record<string, string | undefined> = {};
      for (const n of Object.keys(shipped)) { const f = fingerprint(join(dir, n)); if (f !== installed[n]) prints[n] = f; }
      agentFolders.push({ folder: a.skillsDir, differs: Object.keys(prints), prints });
    }
    if (a.subagentsDir && reviewerFiles.some(f => !existsSync(join(root, a.subagentsDir!, f)))) missing.push(a.subagentsDir);
  }
  const stamp = readStamp(root);
  return { version, ...(latest !== undefined ? { latest } : {}), ...(stamp ? { stamp } : {}), shipped, installed, agentFolders, missing, unknownAgents };
}

function isDir(p: string): boolean { try { return statSync(p).isDirectory(); } catch { return false; } }
