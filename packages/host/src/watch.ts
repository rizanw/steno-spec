// Says when a folder's agent instruction files may have changed. Some hosts (Paseo) give a plugin no file watcher, so
// this uses fs.watch on the few folders the files live in: none of them recursive, which some platforms cannot do.
// The host lists the files again with core's `listInstructions` on each call.
import { lstatSync, readdirSync, statSync, watch, type FSWatcher } from 'node:fs';
import { join } from 'node:path';
import { AGENT_INSTRUCTION_DIRS, AGENT_INSTRUCTION_FILES, AGENTS, ROOT_INSTRUCTIONS } from '@steno/core/host';

const at = (folder: string, path: string) => join(folder, ...path.split('/'));

// `.cursor` is watched too, though no file is listed from it: creating `.cursor/rules` inside an existing `.cursor`
// is reported there and nowhere else.
const WATCHED = ['', '.github', '.cursor', ...AGENT_INSTRUCTION_DIRS.map(d => d.dir)];

/** Names whose arrival or removal in a watched folder can add or remove a watched folder. */
const FOLDERS = new Set(['.github', '.cursor', 'instructions', 'rules']);

/** At the root only these names matter; anything else there, such as a build writing files, is not ours. */
const AT_ROOT = new Set<string>([...ROOT_INSTRUCTIONS, ...AGENT_INSTRUCTION_FILES.filter(f => !f.includes('/')), ...FOLDERS]);

/**
 * Call `changed` whenever the instruction files may have changed, until `signal` aborts. A folder that does not
 * exist yet is skipped; when one of them appears or goes, the watches are brought up to date, so a `.cursor/rules`
 * created later is watched from then on. The caller lists the files again on each call.
 */
export function watchInstructions(folder: string, changed: () => void, signal: AbortSignal): void {
  // Each watch is kept with the folder's inode. Re-arming only touches folders that appeared, went or were replaced:
  // closing a live watch to open it again would drop whatever it reported in between.
  const watchers = new Map<string, { watcher: FSWatcher; ino: number }>();
  const drop = (dir: string) => { watchers.get(dir)?.watcher.close(); watchers.delete(dir); };
  const close = () => { for (const dir of [...watchers.keys()]) drop(dir); };
  const arm = () => {
    if (signal.aborted) return;
    for (const dir of WATCHED) {
      const path = dir ? at(folder, dir) : folder;
      let ino: number | undefined;
      try { const s = statSync(path); if (s.isDirectory()) ino = s.ino; } catch { /* not there yet */ }
      const held = watchers.get(dir);
      if (held && held.ino === ino) continue;
      drop(dir);
      if (ino === undefined) continue;
      try {
        const watcher = watch(path, (_event, name) => {
          const file = name?.toString();
          if (!dir && file && !AT_ROOT.has(file)) return;
          // some platforms give no name; the folder set may have changed, so checking it again is the safe reading
          if (!file || FOLDERS.has(file)) arm();
          changed();
        });
        // a watched folder that is removed errors on some platforms; its parent's event brings the rest up to date
        watcher.on('error', () => { if (watchers.get(dir)?.watcher === watcher) drop(dir); });
        watchers.set(dir, { watcher, ino });
      } catch {
        // removed between the check and the watch; its parent reports it if it comes back
      }
    }
  };
  signal.addEventListener('abort', close, { once: true });
  arm();
}

/** The folders steno installs into besides `.agents/skills`: each copied or linked agent skills folder, and the reviewer folders. */
const SKILL_FOLDERS = [...new Set(AGENTS.filter(a => !a.native).flatMap(a => [a.skillsDir, ...(a.subagentsDir ? [a.subagentsDir] : [])]))];
const SKILLS_DIRS = new Set(['.agents/skills', ...AGENTS.filter(a => !a.native).map(a => a.skillsDir)]);
const STENO_SKILL = /^steno-/;

/** Every folder to watch now, each with the only names that matter in it, or none when every name does. */
function skillWatches(folder: string): Map<string, Set<string> | undefined> {
  // the config names the agents, so adding one there leaves its folder to be installed
  const dirs = new Map<string, Set<string> | undefined>([['.steno', new Set(['config.yaml'])], ['.agents', new Set(['skills'])], ['.agents/skills', undefined]]);
  for (const dir of SKILL_FOLDERS) {
    // the parent, for when the folder itself appears or goes
    const slash = dir.lastIndexOf('/');
    const parent = dir.slice(0, slash), name = dir.slice(slash + 1);
    const seen = dirs.get(parent);
    if (!dirs.has(parent) || seen) dirs.set(parent, new Set([...(seen ?? []), name]));
    dirs.set(dir, undefined);
  }
  // A copied skill is a real folder, and an edit inside it is what makes it differ; a link is watched at its target.
  for (const dir of SKILLS_DIRS) {
    let names: string[] = [];
    try { names = readdirSync(at(folder, dir)).filter(n => STENO_SKILL.test(n)); } catch { /* not there */ }
    for (const n of names) { try { if (lstatSync(at(folder, `${dir}/${n}`)).isDirectory()) dirs.set(`${dir}/${n}`, undefined); } catch { /* gone */ } }
  }
  return dirs;
}

/**
 * Call `changed` once things settle after the project's installed skills may have changed, until `signal` aborts.
 * An install or `steno update` rewrites the stamp in `.agents/skills`; a hand edit, a deleted skill or a deleted agent
 * folder changes whether the skills differ from what steno would install, and so does an agent added to
 * `.steno/config.yaml`. So this watches that file, and, without recursing (which
 * some platforms cannot do), `.agents/skills`, each agent's skills and reviewer folder, the folders holding those,
 * and each `steno-*` skill folder that is a real folder. A file nested deeper in a skill, such as a reviewer persona,
 * is not seen until something else changes. An update writes many files, so calls are held until `settleMs` passes
 * with no new change.
 */
export function watchSkills(folder: string, changed: () => void, signal: AbortSignal, settleMs = 500): void {
  const watchers = new Map<string, { watcher: FSWatcher; ino: number }>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const fire = () => { if (timer) clearTimeout(timer); timer = setTimeout(() => { timer = undefined; if (!signal.aborted) changed(); }, settleMs); };
  const drop = (dir: string) => { watchers.get(dir)?.watcher.close(); watchers.delete(dir); };
  const arm = () => {
    if (signal.aborted) return;
    const wanted = skillWatches(folder);
    for (const dir of [...watchers.keys()]) if (!wanted.has(dir)) drop(dir);
    for (const [dir, only] of wanted) {
      let ino: number | undefined;
      try { const s = statSync(at(folder, dir)); if (s.isDirectory()) ino = s.ino; } catch { /* not there yet */ }
      if (watchers.get(dir)?.ino === ino) continue;
      drop(dir);
      if (ino === undefined) continue;
      try {
        const watcher = watch(at(folder, dir), (_event, name) => {
          // some platforms give no name, so any change could be the one that matters
          if (only && name !== null && !only.has(name.toString())) return;
          arm();
          fire();
        });
        watcher.on('error', () => { if (watchers.get(dir)?.watcher === watcher) drop(dir); });
        watchers.set(dir, { watcher, ino });
      } catch { /* removed between the check and the watch; its parent reports it if it comes back */ }
    }
  };
  signal.addEventListener('abort', () => { if (timer) clearTimeout(timer); for (const dir of [...watchers.keys()]) drop(dir); }, { once: true });
  arm();
}
