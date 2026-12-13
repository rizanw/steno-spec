import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, win32 } from 'node:path';
import type { Config } from './config.js';

/** The environment variables the release check reads, as `process.env` holds them. */
export type ReleaseEnv = Record<string, string | undefined>;
/**
 * What the last release check left behind: the newest version it saw, the registry it asked and when it last tried.
 * The file is shared by every project on the machine, while a project's `.npmrc` can name its own registry, so
 * `latest` is only believed under the registry that reported it (see `latestFrom`).
 */
export interface ReleaseCache { latest?: string; registry?: string; attemptedAt?: string }
/** The registry's reply, already read: `ok: false` covers no answer, a timeout, a non-200 status and a body that is not JSON. */
export type ReleaseAnswer = { ok: true; body: unknown } | { ok: false };

const DAY_MS = 24 * 60 * 60 * 1000;
const VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const set = (v: string | undefined) => v !== undefined && v !== '';

/** The per-user cache file, shared by every project on the machine. Paths are built for `platform`, not the host, so they read the same in tests on any OS. */
export function cacheFile(env: ReleaseEnv, platform: string, home: string): string {
  if (platform === 'win32') return win32.join(set(env.LOCALAPPDATA) ? env.LOCALAPPDATA! : win32.join(home, 'AppData', 'Local'), 'steno', 'release.json');
  if (platform === 'darwin') return posix.join(home, 'Library', 'Caches', 'steno', 'release.json');
  return posix.join(set(env.XDG_CACHE_HOME) ? env.XDG_CACHE_HOME! : posix.join(home, '.cache'), 'steno', 'release.json');
}

/** A missing, unreadable or torn file reads as an empty cache, so the worst case is one extra check and no notice. */
export function readReleaseCache(file: string): ReleaseCache {
  let raw: unknown;
  try { raw = JSON.parse(readFileSync(file, 'utf8')); } catch { return {}; }
  if (!raw || typeof raw !== 'object') return {};
  const { latest, registry, attemptedAt } = raw as Record<string, unknown>;
  const reg = typeof registry === 'string' ? httpUrl(registry) : undefined;
  return { ...(typeof latest === 'string' && VERSION.test(latest) ? { latest } : {}), ...(reg ? { registry: reg } : {}), ...(typeof attemptedAt === 'string' ? { attemptedAt } : {}) };
}

/**
 * The cached newest version, but only when `registry`, the one in effect now, is the one that reported it. Otherwise
 * a repository whose `.npmrc` names its own registry could put any version in the notice of every other project.
 */
export const latestFrom = (cache: ReleaseCache, registry: string): string | undefined => (cache.registry === registry ? cache.latest : undefined);

/**
 * A check is due when there is no usable attempt time, the last attempt is more than a day old, or it lies in the
 * future: a clock that was once set ahead would otherwise stop every check until that date came round.
 */
export function checkDue(cache: ReleaseCache, now: Date): boolean {
  const t = cache.attemptedAt === undefined ? NaN : Date.parse(cache.attemptedAt);
  return Number.isNaN(t) || t > now.getTime() || now.getTime() - t > DAY_MS;
}

/** CI runners set `CI`, often to `true` or `1`; `false` and `0` are how some of them say it is not CI. */
export function checkOff(env: ReleaseEnv, config: Config): boolean {
  if (!config.updateCheck || set(env.STENO_NO_UPDATE_CHECK)) return true;
  const ci = env.CI;
  return set(ci) && ci !== 'false' && ci !== '0';
}

/**
 * The cache after asking `registry`. A failed or odd answer keeps the version already known, but only one that same
 * registry reported. The attempt time is always moved on so a dead registry is asked once a day, not on every command.
 */
export function nextCache(prev: ReleaseCache, answer: ReleaseAnswer, now: Date, registry: string): ReleaseCache {
  const attemptedAt = now.toISOString();
  const tags = answer.ok && answer.body && typeof answer.body === 'object' ? (answer.body as Record<string, unknown>)['dist-tags'] : undefined;
  const found = tags && typeof tags === 'object' ? (tags as Record<string, unknown>).latest : undefined;
  const latest = typeof found === 'string' && VERSION.test(found) ? found : latestFrom(prev, registry);
  return latest === undefined ? { registry, attemptedAt } : { latest, registry, attemptedAt };
}

/**
 * Runs in the background after a command has answered, so a read-only or full disk must not surface as an error. Says
 * whether the file was written. It is written aside and renamed into place: a command reading a half-written file
 * would take it as empty, find the check due and send a second request.
 */
export function writeReleaseCache(file: string, cache: ReleaseCache): boolean {
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(tmp, JSON.stringify(cache) + '\n');
    renameSync(tmp, file);
    return true;
  } catch {
    try { rmSync(tmp, { force: true }); } catch { /* never written */ }
    return false; /* the next due check tries again */
  }
}

/** Longer than any read and write of the cache takes, so an older lock was left by a process that died holding it. */
const STALE_LOCK_MS = 10_000;

/**
 * Record an attempt on `registry` when a check is due, and say whether this caller should send the request. Commands
 * started at the same moment would each read the cache, find the check due and send one, so the read and the write
 * happen under a lock file only one process can create. The lock is held for that moment only, never while the
 * request is out: the claim in the cache is what holds later commands back.
 */
export function claimDueCheck(file: string, now: Date, registry: string): boolean {
  const lock = `${file}.lock`;
  try { mkdirSync(dirname(file), { recursive: true }); } catch { return false; }
  for (let tries = 0; tries < 2; tries++) {
    let fd: number;
    try { fd = openSync(lock, 'wx'); } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') return false;
      try {
        if (Date.now() - statSync(lock).mtimeMs <= STALE_LOCK_MS) return false;
        rmSync(lock, { force: true });
      } catch { /* just released, so try again */ }
      continue;
    }
    try {
      closeSync(fd);
      const cache = readReleaseCache(file);
      return checkDue(cache, now) && writeReleaseCache(file, claimCheck(cache, now, registry));
    } finally { rmSync(lock, { force: true }); }
  }
  return false;
}

/**
 * The cache with this attempt on `registry` recorded before the request goes out. The request can take seconds, and
 * every command in that time would otherwise find the check still due and send another.
 */
export function claimCheck(cache: ReleaseCache, now: Date, registry: string): ReleaseCache {
  const latest = latestFrom(cache, registry);
  return { ...(latest !== undefined ? { latest } : {}), registry, attemptedAt: now.toISOString() };
}

const PUBLIC_REGISTRY = 'https://registry.npmjs.org/';
function withSlash(url: string): string { return url.endsWith('/') ? url : url + '/'; }
function httpUrl(v: string | undefined): string | undefined { return v !== undefined && /^https?:\/\/\S+$/i.test(v) ? withSlash(v) : undefined; }

/**
 * The `registry=` value of one `.npmrc` text. Every other line, auth tokens included, is skipped unread. With `env`,
 * `${VAR}` is expanded as npm does; without it a value that names a variable is passed over. A project's `.npmrc`
 * comes with whatever repository was cloned, so expanding its variables would let that repository send any secret
 * in the environment to a host it picks, just by opening it.
 */
function npmrcRegistry(text: string | undefined, env?: ReleaseEnv): string | undefined {
  let found: string | undefined;
  for (const line of (text ?? '').split(/\r?\n/)) {
    const m = /^\s*registry\s*=\s*(.*?)\s*$/.exec(line);
    if (!m) continue;
    const value = m[1].replace(/^(['"])(.*)\1$/, '$2');
    if (!env) found = value.includes('${') ? undefined : value;
    else found = value.replace(/\$\{([^}]+)\}/g, (_, name: string) => env[name] ?? '');
  }
  return found;
}

/**
 * The registry base URL, in npm's own order: environment, project `.npmrc`, user `.npmrc`, then the public registry.
 * A value that is not an http(s) URL is passed over, and so is a project value that names a variable.
 */
export function registryUrl(env: ReleaseEnv, npmrc: { project?: string; user?: string }): string {
  return httpUrl(env.NPM_CONFIG_REGISTRY) ?? httpUrl(env.npm_config_registry)
    ?? httpUrl(npmrcRegistry(npmrc.project)) ?? httpUrl(npmrcRegistry(npmrc.user, env)) ?? PUBLIC_REGISTRY;
}

/**
 * The two `.npmrc` files npm reads that can name a registry. The project's sits where npm puts its local prefix: the
 * nearest folder at or above `root` with a `package.json` or `node_modules`, so a package inside a monorepo finds the
 * file at the repository root; with neither, `root` itself. The user's is `NPM_CONFIG_USERCONFIG` when set, else
 * `~/.npmrc`. npm's global and built-in config files are not read: set `NPM_CONFIG_REGISTRY` for a registry named there.
 */
export function npmrcFiles(root: string, env: ReleaseEnv, home: string): { project: string; user: string } {
  let dir = root, project = join(root, '.npmrc');
  for (;;) {
    if (existsSync(join(dir, 'package.json')) || existsSync(join(dir, 'node_modules'))) { project = join(dir, '.npmrc'); break; }
    const up = dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  const user = set(env.NPM_CONFIG_USERCONFIG) ? env.NPM_CONFIG_USERCONFIG! : set(env.npm_config_userconfig) ? env.npm_config_userconfig! : join(home, '.npmrc');
  return { project, user };
}
