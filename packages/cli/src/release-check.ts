import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nextCache, readReleaseCache, registryUrl, writeReleaseCache, type ReleaseAnswer } from '@steno/core';

const read = (p: string) => { try { return readFileSync(p, 'utf8'); } catch { return undefined; } };

/**
 * Ask the registry for the newest release in a separate process that outlives this command, so no command ever
 * waits on the network. `import.meta.url` is whichever bundle is running (the published bin or a plugin's copy),
 * so the child runs the same CLI. Any failure is swallowed: the command's own output must not change.
 */
export function startReleaseCheck(root: string, cacheFile: string): void {
  try {
    const url = registryUrl(process.env, { project: read(join(root, '.npmrc')), user: read(join(homedir(), '.npmrc')) }) + 'steno-spec';
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), 'release-check', url, cacheFile], { detached: true, stdio: 'ignore', windowsHide: true });
    // A missing executable is reported as an event, not thrown; unheard, it would crash the command.
    child.on('error', () => {});
    child.unref();
  } catch { /* the next command tries again */ }
}

/**
 * The background half: one GET with the abbreviated metadata npm install itself asks for, and no other header,
 * so neither a login token nor anything about the project leaves the machine. Prints nothing.
 */
export async function runReleaseCheck(url: string, cacheFile: string, fetchFn: typeof fetch = fetch, now = () => new Date()): Promise<void> {
  let answer: ReleaseAnswer = { ok: false };
  try {
    const res = await fetchFn(url, { headers: { Accept: 'application/vnd.npm.install-v1+json' }, signal: AbortSignal.timeout(5000) });
    if (res.status === 200) answer = { ok: true, body: await res.json() };
  } catch { /* unreachable, slow or not JSON: keep what the cache knows */ }
  // Read the cache again here, not when the command started: another check may have written it meanwhile.
  writeReleaseCache(cacheFile, nextCache(readReleaseCache(cacheFile), answer, now()));
}
