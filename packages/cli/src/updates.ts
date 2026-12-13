import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { cacheFile, checkDue, claimCheck, writeReleaseCache, checkOff, loadUpdateInputs, readConfig, readReleaseCache, updateFindings, type UpdateFinding } from '@steno/core';
import { skillsSource } from './commands/init.js';
import { startReleaseCheck } from './release-check.js';
import type { Ctx } from './io.js';

declare const __STENO_VERSION__: string;

/**
 * What is out of date for this project, answered from the release cache and the files on disk, never the network.
 * Starts the background release check when one is due. Only status, next and update call this, so other commands
 * stay quiet. A folder that is not set up has no skills of its own to compare, so it gets the release notice only.
 * Anything that goes wrong here yields no notices rather than breaking the command.
 */
export function collectUpdates(ctx: Ctx): UpdateFinding[] {
  try {
    const env = process.env;
    const file = cacheFile(env, process.platform, homedir());
    const cache = readReleaseCache(file);
    const off = checkOff(env, readConfig(ctx.root).config);
    // Claimed first, so commands that run while the request is out find it done. A cache that cannot be written
    // could not hold the answer either, so no request is sent at all.
    if (!off && checkDue(cache, new Date()) && writeReleaseCache(file, claimCheck(cache, new Date()))) startReleaseCheck(ctx.root, file);
    const findings = updateFindings(loadUpdateInputs(ctx.root, skillsSource(), __STENO_VERSION__, off ? undefined : cache.latest));
    return existsSync(join(ctx.root, '.steno')) ? findings : findings.filter(f => f.kind === 'newer-release');
  } catch { return []; }
}

/** One `steno: MESSAGE` line per finding on standard error; with --json the findings travel in the output instead. */
export function reportUpdates(ctx: Ctx, findings: UpdateFinding[]): void {
  if (!ctx.json) for (const f of findings) process.stderr.write(`steno: ${f.message}\n`);
}
