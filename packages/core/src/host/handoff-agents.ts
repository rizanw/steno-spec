// Which coding agents a hand-off offers. Both hosts call these, so they agree on the list, the hint and when a
// remembered agent no longer counts.
import { AGENTS } from '../agent-table.js';

/**
 * The keys of `startable` that `recorded` lists, in `startable`'s order. `undefined` when nothing is recorded (no tree
 * has arrived, or the config lists no agents), which a host reads as "offer every agent it can start".
 */
export function offeredKeys(recorded: string[] | undefined, startable: string[]): string[] | undefined {
  // `steno init` always records at least one agent, so an empty list means a config written before agents were
  // recorded, by hand, or with a bad `agents:` value; refusing every agent there would leave the user no way to hand off.
  if (!recorded?.length) return undefined;
  const listed = new Set(recorded);
  return startable.filter(k => listed.has(k));
}

/** What a host shows when no recorded agent can be started; it names only keys `steno init --agent` accepts. */
export function initHint(startable: string[]): string {
  const known = new Set(AGENTS.map(a => a.key));
  const keys = startable.filter(k => known.has(k));
  if (!keys.length) return 'No agent steno can hand work to was found here.';
  return `None of the agents this project records can be started here. Run steno init --agent KEY with one of: ${keys.join(', ')}`;
}

/** The remembered agent while it is still offered, else `undefined`, so the host opens its picker instead. */
export function keepSaved(saved: string | undefined, offered: string[] | undefined): string | undefined {
  return offered === undefined || (saved !== undefined && offered.includes(saved)) ? saved : undefined;
}
