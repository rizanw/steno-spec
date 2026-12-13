import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { cacheFile, checkDue, claimDueCheck, checkOff, latestFrom, loadUpdateInputs, readConfig, readReleaseCache, updateFindings, StenoError, type UpdateFinding, type UpdatePlan } from '@steno/core';
import { skillsSource } from './commands/init.js';
import { currentRegistry, startReleaseCheck } from './release-check.js';
import type { Ctx } from './io.js';

declare const __STENO_VERSION__: string;

/**
 * What is out of date for this project, answered from the release cache and the files on disk, never the network.
 * Starts the background release check when one is due, unless `startCheck` is false: `update --check` only reads,
 * so it neither writes the cache nor asks the registry. Only status, next and update call this, so other commands
 * stay quiet. A folder that is not set up has no skills of its own to compare, so it gets the release notice only.
 * Anything that goes wrong here yields no notices rather than breaking the command.
 */
export function collectUpdates(ctx: Ctx, opts: { startCheck: boolean } = { startCheck: true }): UpdateFinding[] {
  try {
    const env = process.env;
    const file = cacheFile(env, process.platform, homedir());
    const cache = readReleaseCache(file);
    const off = checkOff(env, readConfig(ctx.root).config);
    const registry = off ? '' : currentRegistry(ctx.root);
    // Claimed first, so commands that run while the request is out find it done. A cache that cannot be written
    // could not hold the answer either, so no request is sent at all. Reading first lets most runs skip the lock.
    const now = new Date();
    if (!off && opts.startCheck && checkDue(cache, now) && claimDueCheck(file, now, registry)) startReleaseCheck(registry, file);
    const findings = updateFindings(loadUpdateInputs(ctx.root, skillsSource(), __STENO_VERSION__, off ? undefined : latestFrom(cache, registry)));
    return existsSync(join(ctx.root, '.steno')) ? findings : findings.filter(f => f.kind === 'newer-release');
  } catch { return []; }
}

/** One `steno: MESSAGE` line per finding on standard error; with --json the findings travel in the output instead. */
export function reportUpdates(ctx: Ctx, findings: UpdateFinding[]): void {
  if (!ctx.json) for (const f of findings) process.stderr.write(`steno: ${f.message}\n`);
}

/**
 * The error for a refused skills install, the same from `init` and `update` so a plugin reads one shape. `command` is
 * the one the user ran, so the way out it names is that command with `--force`.
 */
export function refusalError(refuse: Extract<UpdatePlan, { refuse: unknown }>['refuse'], stampVersion: string | undefined, command: string): StenoError {
  const { reason, findings } = refuse;
  if (reason === 'cli-older')
    return new StenoError('failed', `this steno (${__STENO_VERSION__}) is older than the one that installed the skills (${stampVersion}): npm install -g steno-spec, or ${command} --force`, { reason, findings });
  return new StenoError('failed', `skills edited since steno installed them: ${findings.map(f => f.file).join(', ')}; ${command} --force overwrites them`, { reason, findings });
}
