import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, posix, win32 } from 'node:path';
import type { Config } from './config.js';

/** The environment variables the release check reads, as `process.env` holds them. */
export type ReleaseEnv = Record<string, string | undefined>;
/** What the last release check left behind: the newest version it saw and when it last tried. */
export interface ReleaseCache { latest?: string; attemptedAt?: string }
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
  const { latest, attemptedAt } = raw as Record<string, unknown>;
  return { ...(typeof latest === 'string' && VERSION.test(latest) ? { latest } : {}), ...(typeof attemptedAt === 'string' ? { attemptedAt } : {}) };
}

/** A check is due when there is no usable attempt time or the last attempt is more than a day old. */
export function checkDue(cache: ReleaseCache, now: Date): boolean {
  const t = cache.attemptedAt === undefined ? NaN : Date.parse(cache.attemptedAt);
  return Number.isNaN(t) || now.getTime() - t > DAY_MS;
}

/** CI runners set `CI`, often to `true` or `1`; `false` and `0` are how some of them say it is not CI. */
export function checkOff(env: ReleaseEnv, config: Config): boolean {
  if (!config.updateCheck || set(env.STENO_NO_UPDATE_CHECK)) return true;
  const ci = env.CI;
  return set(ci) && ci !== 'false' && ci !== '0';
}

/** A failed or odd answer keeps the version already known; the attempt time is always moved on so a dead registry is asked once a day, not on every command. */
export function nextCache(prev: ReleaseCache, answer: ReleaseAnswer, now: Date): ReleaseCache {
  const attemptedAt = now.toISOString();
  const tags = answer.ok && answer.body && typeof answer.body === 'object' ? (answer.body as Record<string, unknown>)['dist-tags'] : undefined;
  const found = tags && typeof tags === 'object' ? (tags as Record<string, unknown>).latest : undefined;
  const latest = typeof found === 'string' && VERSION.test(found) ? found : prev.latest;
  return latest === undefined ? { attemptedAt } : { latest, attemptedAt };
}

/** Runs in the background after a command has answered, so a read-only or full disk must not surface as an error. Says whether the file was written. */
export function writeReleaseCache(file: string, cache: ReleaseCache): boolean {
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(cache) + '\n');
    return true;
  } catch { return false; /* the next due check tries again */ }
}

/**
 * The cache with this attempt recorded before the request goes out. The request can take seconds, and every command
 * in that time would otherwise find the check still due and send another.
 */
export function claimCheck(cache: ReleaseCache, now: Date): ReleaseCache { return { ...cache, attemptedAt: now.toISOString() }; }

const PUBLIC_REGISTRY = 'https://registry.npmjs.org/';
const withSlash = (url: string) => (url.endsWith('/') ? url : url + '/');
const httpUrl = (v: string | undefined) => (v !== undefined && /^https?:\/\/\S+$/i.test(v) ? withSlash(v) : undefined);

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
