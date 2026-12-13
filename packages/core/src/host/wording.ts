// What a host says around reopening, about its skills and about the agents' `steno`, so every host uses the same
// words. Reopening undoes a step the user took on purpose, which is why it asks first and says what is kept.
import { PROTOCOL_VERSION, type StructuredError, type UpdateFinding } from '../contract.js';
import { atLeast } from './version.js';

/** A task of a spec, or the whole spec when `task` is absent. */
export interface ReopenTarget { spec: string; task?: string }

/** The question before reopening, and the line under it that says what stays. */
export function reopenWording(r: ReopenTarget): { title: string; body: string } {
  if (r.task === undefined) {
    return { title: `Reopen ${r.spec}?`, body: 'steno moves the spec back to execution so you can add tasks; its approvals and finished tasks stay.' };
  }
  return { title: `Reopen ${r.task} of ${r.spec}?`, body: 'steno marks the task open again; the code it wrote stays as it is.' };
}

/** The message once the server reopened it. */
export function reopenedMessage(r: ReopenTarget): string {
  return r.task === undefined ? `${r.spec} is open again. Add tasks to tasks.md, then run them.` : `${r.task} of ${r.spec} is open again.`;
}

/** The plugins that ship a copy of the CLI, each with its own name and the store it updates from. */
export type PluginHost = 'vscode' | 'paseo' | 'orca';
const PLUGINS: Record<PluginHost, { kind: string; store: string }> = {
  vscode: { kind: 'extension', store: 'the Visual Studio Marketplace or Open VSX' },
  paseo: { kind: 'plugin', store: 'Paseo plugins' },
  orca: { kind: 'plugin', store: 'Orca plugins' },
};

/** One line a plugin shows about the project's skills; `refresh` says it comes with a Refresh skills action. */
export interface SkillsNotice { text: string; refresh: boolean }

/** The line when the project's skills come from a steno newer than the plugin: only a plugin update helps. */
export function newerSkillsNotice(plugin: PluginHost): string {
  const { kind, store } = PLUGINS[plugin];
  return `This project's skills come from a newer steno. Update the steno ${kind} from ${store}.`;
}

/** The command that overwrites edited skills, pinned to `bundled` when the plugin knows it; see `refreshRefusal` for why. */
function forceCommand(plugin: PluginHost, bundled: string | undefined): string {
  return bundled === undefined ? '`steno update --force` to overwrite them' : `\`npx steno-spec@${bundled} update --force\` to overwrite them with this ${PLUGINS[plugin].kind}'s skills`;
}

/**
 * The notices for what `update --check` found. Outdated skills and agent folders that differ are one notice with
 * every name in it, since one refresh fixes both. When any of them needs `--force`, a refresh is certain to be
 * refused, since `steno update` refuses while anything is edited, so that notice names the edit and the command
 * instead of offering one. A newer release is the CLI's own notice: a plugin updates through its store, so it shows none.
 */
export function skillsNotices(findings: UpdateFinding[], plugin: PluginHost, bundled?: string): SkillsNotice[] {
  const notices: SkillsNotice[] = [];
  if (findings.some(f => f.kind === 'cli-older-than-skills')) notices.push({ text: newerSkillsNotice(plugin), refresh: false });
  const unknown = [...new Set(findings.filter(f => f.kind === 'unknown-agent').flatMap(f => f.agents ?? []))];
  if (unknown.length) {
    const { kind, store } = PLUGINS[plugin];
    notices.push({ text: `.steno/config.yaml names agents this steno does not know (${unknown.join(', ')}), so they get no skills. Update the steno ${kind} from ${store}, or fix the name.`, refresh: false });
  }
  const stale = findings.filter(f => f.kind === 'skills-outdated' || f.kind === 'agent-folder-differs');
  if (stale.length) {
    const names = [...new Set(stale.flatMap(f => f.skills ?? []))].sort();
    const list = names.length ? ` (${names.join(', ')})` : '';
    if (stale.some(f => f.command.endsWith('--force'))) {
      notices.push({ text: `steno skills in this project differ from this ${PLUGINS[plugin].kind}'s${list}, and some were edited since steno installed them, so a refresh would be refused. Run ${forceCommand(plugin, bundled)}.`, refresh: false });
    } else notices.push({ text: `steno skills in this project are out of date${list}.`, refresh: true });
  }
  return notices;
}

/** What a plugin says once a refresh finished, naming where edited copies were kept, if any were. */
export function refreshedMessage(r: { updated: string[]; upToDate?: true; backedUp?: string[] }): string {
  const done = r.upToDate || !r.updated.length ? 'steno skills are up to date.' : `Updated the steno skills: ${r.updated.join(', ')}.`;
  return r.backedUp?.length ? `${done} Your edited copies were kept first: ${r.backedUp.join(', ')}.` : done;
}

/**
 * What a plugin says when a refresh was refused. Edited skills are named, with the command that overwrites them;
 * skills from a newer steno need a newer plugin. Any other refusal keeps the CLI's own words. `bundled` is the CLI
 * version the plugin ships, undefined before the plugin has heard it: the command is pinned to it, since a `steno` on the PATH of another version would
 * install its own skills, and the plugin would report them as out of date or newer straight after.
 */
export function refreshRefusal(error: StructuredError, plugin: PluginHost, bundled: string | undefined): string {
  if (error.reason === 'edited-skills') {
    // a path, not a bare name: the same skill can be edited in the main folder and in an agent's copied one
    const names = (error.findings ?? []).map(f => f.file).filter(Boolean);
    const head = `These steno skills were edited since steno installed them: ${names.join(', ')}.`;
    return `${head} Run ${forceCommand(plugin, bundled)}.`;
  }
  if (error.reason === 'cli-older') return newerSkillsNotice(plugin);
  return error.message;
}

/** What the agents' `steno` said about itself, and `bundled`, the CLI version the plugin tells them to install. */
export interface AgentSteno { found: boolean; protocol?: number; version?: string; bundled: string; matches: boolean }

/** The command that installs a `steno` the agents can run, pinned to the version the plugin bundles. */
export const installCommand = (version: string): string => `npm install -g steno-spec@${version}`;

/** What a plugin warns about the agents' `steno`, calling itself an extension or a plugin as its host does; nothing when it matches. */
export function agentStenoWarning(agentSteno: AgentSteno, plugin: PluginHost): string | undefined {
  const { found, protocol, version, matches, bundled } = agentSteno;
  if (matches) return undefined;
  const { kind } = PLUGINS[plugin];
  const install = installCommand(bundled);
  if (!found) return `Your coding agents have no steno command. This ${kind} bundles ${bundled}. Install it: ${install}`;
  if (version !== undefined && !atLeast(version, bundled)) {
    return `The steno your coding agents run is ${version}, older than this ${kind}'s ${bundled}. Install the current one: ${install}`;
  }
  const speaks = protocol === undefined ? 'an unknown protocol' : `protocol ${protocol}`;
  return `The steno your coding agents run${version === undefined ? '' : `, ${version},`} speaks ${speaks}, not protocol ${PROTOCOL_VERSION} like this ${kind} (${bundled}). Install the current one: ${install}`;
}
