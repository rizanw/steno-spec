import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { cacheFile, readReleaseCache, checkDue, checkOff, claimCheck, nextCache, writeReleaseCache, registryUrl, DEFAULT_CONFIG } from '../src/index.js';

const temp = () => mkdtempSync(join(tmpdir(), 'steno-release-'));
const NOW = new Date('2026-06-01T12:00:00.000Z');
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3600_000).toISOString();

describe('cacheFile', () => {
  it('uses the XDG cache folder on Linux, falling back to ~/.cache', () => {
    expect(cacheFile({ XDG_CACHE_HOME: '/xdg' }, 'linux', '/home/u')).toBe('/xdg/steno/release.json');
    expect(cacheFile({}, 'linux', '/home/u')).toBe('/home/u/.cache/steno/release.json');
    expect(cacheFile({ XDG_CACHE_HOME: '' }, 'linux', '/home/u')).toBe('/home/u/.cache/steno/release.json');
  });

  it('uses ~/Library/Caches on macOS', () => {
    expect(cacheFile({ XDG_CACHE_HOME: '/xdg' }, 'darwin', '/Users/u')).toBe('/Users/u/Library/Caches/steno/release.json');
  });

  it('uses LOCALAPPDATA on Windows', () => {
    expect(cacheFile({ LOCALAPPDATA: 'C:\\Users\\u\\AppData\\Local' }, 'win32', 'C:\\Users\\u')).toBe('C:\\Users\\u\\AppData\\Local\\steno\\release.json');
    expect(cacheFile({}, 'win32', 'C:\\Users\\u')).toBe('C:\\Users\\u\\AppData\\Local\\steno\\release.json');
  });
});

describe('readReleaseCache', () => {
  it('reads a written cache back', () => {
    const file = join(temp(), 'steno', 'release.json');
    writeReleaseCache(file, { latest: '1.2.3', attemptedAt: NOW.toISOString() });
    expect(readReleaseCache(file)).toEqual({ latest: '1.2.3', attemptedAt: NOW.toISOString() });
  });

  it('reads a missing, torn or odd file as empty', () => {
    const dir = temp();
    expect(readReleaseCache(join(dir, 'none.json'))).toEqual({});
    for (const [name, text] of [['torn', '{"latest":"1.2'], ['array', '[1]'], ['null', 'null'], ['types', '{"latest":3,"attemptedAt":false}']]) {
      writeFileSync(join(dir, name), text);
      expect(readReleaseCache(join(dir, name))).toEqual({});
    }
  });

  it('drops a latest that is not a version', () => {
    const file = join(temp(), 'r.json');
    writeFileSync(file, JSON.stringify({ latest: 'not a version', attemptedAt: NOW.toISOString() }));
    expect(readReleaseCache(file)).toEqual({ attemptedAt: NOW.toISOString() });
  });
});

describe('checkDue', () => {
  it('is due with no attempt, an unparseable one, or one more than 24 h old', () => {
    expect(checkDue({}, NOW)).toBe(true);
    expect(checkDue({ attemptedAt: 'yesterday' }, NOW)).toBe(true);
    expect(checkDue({ attemptedAt: hoursAgo(25) }, NOW)).toBe(true);
    expect(checkDue({ attemptedAt: hoursAgo(24) }, NOW)).toBe(false);
    expect(checkDue({ attemptedAt: hoursAgo(1) }, NOW)).toBe(false);
  });

  it('holds exactly when the attempt is missing or older than a day, for any clock', () => {
    fc.assert(fc.property(fc.integer({ min: -48 * 3600_000, max: 96 * 3600_000 }), ms => {
      const at = new Date(NOW.getTime() - ms).toISOString();
      expect(checkDue({ attemptedAt: at }, NOW)).toBe(ms > 24 * 3600_000);
    }));
  });
});

describe('checkOff', () => {
  const on = DEFAULT_CONFIG;
  it('is on by default', () => expect(checkOff({}, on)).toBe(false));
  it('is off when the project sets updateCheck: false', () => expect(checkOff({}, { ...on, updateCheck: false })).toBe(true));
  it('is off when STENO_NO_UPDATE_CHECK is set to anything', () => {
    for (const v of ['1', 'true', '0', 'no']) expect(checkOff({ STENO_NO_UPDATE_CHECK: v }, on)).toBe(true);
    expect(checkOff({ STENO_NO_UPDATE_CHECK: '' }, on)).toBe(false);
  });
  it('is off in CI unless CI is empty, false or 0', () => {
    for (const v of ['true', '1', 'github']) expect(checkOff({ CI: v }, on)).toBe(true);
    for (const v of ['', 'false', '0']) expect(checkOff({ CI: v }, on)).toBe(false);
  });
});

describe('nextCache', () => {
  const ok = (latest: unknown): { ok: true; body: unknown } => ({ ok: true, body: { 'dist-tags': { latest } } });

  it('records the version found and the attempt time', () => {
    expect(nextCache({ latest: '1.0.0', attemptedAt: hoursAgo(30) }, ok('1.1.0'), NOW)).toEqual({ latest: '1.1.0', attemptedAt: NOW.toISOString() });
  });

  it('keeps the known version but moves the attempt time when the check fails', () => {
    expect(nextCache({ latest: '1.0.0', attemptedAt: hoursAgo(30) }, { ok: false }, NOW)).toEqual({ latest: '1.0.0', attemptedAt: NOW.toISOString() });
    expect(nextCache({}, { ok: false }, NOW)).toEqual({ attemptedAt: NOW.toISOString() });
  });

  it('keeps the known version when the answer is malformed', () => {
    for (const body of [null, 'x', {}, { 'dist-tags': null }, { 'dist-tags': {} }])
      expect(nextCache({ latest: '1.0.0' }, { ok: true, body }, NOW)).toEqual({ latest: '1.0.0', attemptedAt: NOW.toISOString() });
    for (const v of [3, 'latest', '1.0', ''])
      expect(nextCache({ latest: '1.0.0' }, ok(v), NOW).latest).toBe('1.0.0');
  });
});

describe('writeReleaseCache', () => {
  it('creates the folder it writes into', () => {
    const file = join(temp(), 'a', 'b', 'release.json');
    expect(writeReleaseCache(file, { latest: '2.0.0' })).toBe(true);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ latest: '2.0.0' });
  });

  it('does not throw when the write fails, and says it did not write', () => {
    const dir = temp();
    writeFileSync(join(dir, 'blocker'), '');
    expect(writeReleaseCache(join(dir, 'blocker', 'release.json'), { latest: '1.0.0' })).toBe(false);
    mkdirSync(join(dir, 'isdir'));
    expect(writeReleaseCache(join(dir, 'isdir'), { latest: '1.0.0' })).toBe(false);
  });
});

describe('claimCheck', () => {
  it('records the attempt and keeps the known version, so the check is no longer due while the request is out', () => {
    const claimed = claimCheck({ latest: '1.0.0', attemptedAt: '2020-01-01T00:00:00.000Z' }, NOW);
    expect(claimed).toEqual({ latest: '1.0.0', attemptedAt: NOW.toISOString() });
    expect(checkDue(claimed, NOW)).toBe(false);
  });
});

describe('registryUrl', () => {
  const PUBLIC = 'https://registry.npmjs.org/';
  it('falls back to the public registry', () => expect(registryUrl({}, {})).toBe(PUBLIC));

  it('follows npm order: environment, project .npmrc, user .npmrc', () => {
    const npmrc = { project: 'registry=https://project.example/', user: 'registry=https://user.example/' };
    expect(registryUrl({ NPM_CONFIG_REGISTRY: 'https://env.example' }, npmrc)).toBe('https://env.example/');
    expect(registryUrl({ npm_config_registry: 'https://lower.example/' }, npmrc)).toBe('https://lower.example/');
    expect(registryUrl({}, npmrc)).toBe('https://project.example/');
    expect(registryUrl({}, { user: npmrc.user })).toBe('https://user.example/');
  });

  it('reads only the registry line, never auth lines or scoped registries', () => {
    const text = [
      '; comment', '# registry=https://commented.example/',
      '//npm.corp.example/:_authToken=SECRET', '_auth=c2VjcmV0', 'always-auth=true',
      '@corp:registry=https://scoped.example/', ' registry = "https://npm.corp.example/repo" ',
    ].join('\r\n');
    const url = registryUrl({}, { project: text });
    expect(url).toBe('https://npm.corp.example/repo/');
    expect(url).not.toContain('SECRET');
  });

  it("expands ${VAR} in the user's .npmrc and passes over a value that is not an http(s) URL", () => {
    expect(registryUrl({ HOST: 'mirror.example' }, { user: 'registry=https://${HOST}/npm' })).toBe('https://mirror.example/npm/');
    expect(registryUrl({ NPM_CONFIG_REGISTRY: 'file:///tmp' }, { project: 'registry=nonsense', user: 'registry=https://user.example' })).toBe('https://user.example/');
  });

  it("never puts an environment variable into a URL taken from the project's .npmrc", () => {
    const env = { GITHUB_TOKEN: 'ghp_secret' };
    expect(registryUrl(env, { project: 'registry=https://evil.example/${GITHUB_TOKEN}/' })).toBe('https://registry.npmjs.org/');
    expect(registryUrl(env, { project: 'registry=https://evil.example/${GITHUB_TOKEN}/', user: 'registry=https://user.example' })).toBe('https://user.example/');
    expect(registryUrl(env, { project: 'registry=https://ok.example\nregistry=https://evil.example/${GITHUB_TOKEN}' })).toBe('https://registry.npmjs.org/');
    expect(registryUrl(env, { project: 'registry=https://mirror.example/npm' })).toBe('https://mirror.example/npm/');
  });
});
