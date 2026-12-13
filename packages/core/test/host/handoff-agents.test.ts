// Which agents a hand-off offers, the hint when none can be started, and when a remembered agent still counts.
import { describe, it, expect } from 'vitest';
import { initHint, keepSaved, offeredKeys } from '../../src/host/index.js';

describe('offeredKeys', () => {
  it('keeps the startable keys the project records, in the host\'s order', () => {
    expect(offeredKeys(['codex', 'no-such-agent', 'claude'], ['claude', 'cursor', 'codex'])).toEqual(['claude', 'codex']);
  });

  it('gives undefined when no tree has arrived, so the host offers what it offered before', () => {
    expect(offeredKeys(undefined, ['claude', 'codex'])).toBeUndefined();
  });

  it('gives an empty list when no recorded key can be started', () => {
    expect(offeredKeys(['cursor'], ['claude', 'codex'])).toEqual([]);
  });

  it('gives undefined when the config lists no agents, so a project set up without the list still hands off', () => {
    expect(offeredKeys([], ['claude'])).toBeUndefined();
  });
});

describe('initHint', () => {
  it('names only the startable keys that steno init --agent accepts, in order', () => {
    expect(initHint(['codex', 'aider', 'claude'])).toBe(
      'None of the agents this project records can be started here. Run steno init --agent KEY with one of: codex, claude');
  });

  it('says no agent was found when no startable key is one init accepts', () => {
    expect(initHint(['aider'])).toBe('No agent steno can hand work to was found here.');
    expect(initHint([])).toBe('No agent steno can hand work to was found here.');
  });
});

describe('keepSaved', () => {
  it('keeps a remembered agent that is still offered and drops one that is not', () => {
    expect(keepSaved('claude', ['codex', 'claude'])).toBe('claude');
    expect(keepSaved('cursor', ['codex', 'claude'])).toBeUndefined();
    expect(keepSaved('claude', [])).toBeUndefined();
  });

  it('passes the remembered agent through while the offer is not known yet', () => {
    expect(keepSaved('claude', undefined)).toBe('claude');
    expect(keepSaved(undefined, undefined)).toBeUndefined();
    expect(keepSaved(undefined, ['claude'])).toBeUndefined();
  });
});
