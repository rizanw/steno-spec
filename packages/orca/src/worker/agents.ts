// The coding agents a hand-off can start. steno names agents by the keys `steno init` uses; Orca's `agent.launch`
// takes its own ids. Orca offers no call that lists the agents it can start, so this map is kept by hand against
// the ids in Orca's host types: an agent steno knows and Orca cannot start is left out, never offered and failing.
import { AGENTS } from '@steno/core';
import { offeredKeys } from '@steno/core/host';

const ORCA_IDS: Record<string, string> = {
  codex: 'codex', opencode: 'opencode', antigravity: 'antigravity', claude: 'claude',
  cursor: 'cursor', copilot: 'copilot', gemini: 'gemini', kiro: 'kiro',
  codebuddy: 'codebuddy', grok: 'grok', qoder: 'qoder', qwen: 'qwen-code', pi: 'pi', droid: 'droid',
  devin: 'devin', muse: 'muse', zcode: 'zcode', hermes: 'hermes', dsh: 'dsh',
};

/** The Orca id that starts the agent steno calls `key`, if Orca can start it. */
export const orcaAgent = (key: string): string | undefined => ORCA_IDS[key];

/** The steno key of the agent Orca calls `id`, so a running agent gets its skill call worded as it takes one. */
export const stenoAgent = (id: string): string | undefined => Object.keys(ORCA_IDS).find(key => ORCA_IDS[key] === id);

/**
 * The steno agent keys a hand-off offers, in steno's own order: those Orca can start that `recorded` (the agents the
 * project's config lists) names, or every one Orca can start while the project's list is not known.
 */
export function launchable(recorded?: string[]): string[] {
  const startable = AGENTS.map(a => a.key).filter(key => orcaAgent(key) !== undefined);
  return offeredKeys(recorded, startable) ?? startable;
}
