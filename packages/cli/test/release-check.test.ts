import { describe, it, expect } from 'vitest';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { runReleaseCheck } from '../src/release-check.js';

const NOW = new Date('2026-06-01T00:00:00.000Z');
const cache = () => join(mkdtempSync(join(tmpdir(), 'steno-release-')), 'steno', 'release.json');
const read = (f: string) => JSON.parse(readFileSync(f, 'utf8'));

describe('runReleaseCheck', () => {
  it('asks for the abbreviated metadata with no login header and stores dist-tags.latest', async () => {
    const file = cache();
    let sent: RequestInit | undefined, asked = '';
    const fetchFn = (async (url: string, init?: RequestInit) => { asked = url; sent = init; return new Response(JSON.stringify({ 'dist-tags': { latest: '9.1.0' } }), { status: 200 }); }) as typeof fetch;
    await runReleaseCheck('http://registry.test/', file, fetchFn, () => NOW);
    expect(asked).toBe('http://registry.test/steno-spec');
    expect(sent?.headers).toEqual({ Accept: 'application/vnd.npm.install-v1+json' });
    expect(sent?.signal).toBeInstanceOf(AbortSignal);
    expect(read(file)).toEqual({ latest: '9.1.0', registry: 'http://registry.test/', attemptedAt: NOW.toISOString() });
  });

  it('keeps the known version and records the attempt when the registry fails or answers badly', async () => {
    for (const fetchFn of [
      (async () => { throw new Error('offline'); }) as unknown as typeof fetch,
      (async () => new Response('nope', { status: 503 })) as unknown as typeof fetch,
      (async () => new Response('not json', { status: 200 })) as unknown as typeof fetch,
    ]) {
      const file = cache();
      await runReleaseCheck('http://registry.test/', file, async () => new Response(JSON.stringify({ 'dist-tags': { latest: '1.0.0' } })), () => new Date(0));
      await runReleaseCheck('http://registry.test/', file, fetchFn, () => NOW);
      expect(read(file)).toEqual({ latest: '1.0.0', registry: 'http://registry.test/', attemptedAt: NOW.toISOString() });
    }
  });

  it('never throws, even when the cache cannot be written', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'steno-release-'));
    writeFileSync(join(dir, 'steno'), 'a file where the folder should be');
    await expect(runReleaseCheck('http://x/', join(dir, 'steno', 'release.json'), (async () => { throw new Error('x'); }) as unknown as typeof fetch)).resolves.toBeUndefined();
  });
});
