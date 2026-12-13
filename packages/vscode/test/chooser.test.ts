// The agent chooser: what the picker offers, what gets saved, and the status bar item.
import { describe, it, expect, beforeEach } from 'vitest';
import fc from 'fast-check';
import { EventEmitter, Uri, answers, folder, handlers, installed, memento, recorded, resetRecorded, setActiveEditor, workspace } from './vscode-stub.js';
import { ADAPTERS, type Probe } from '../src/agents.js';
import { AGENT_KEY, AGENTS_KEY, CHOOSE_COMMAND, Chooser, FALLBACK, hostProbe, offer, pickerItems, registerChooser } from '../src/chooser.js';
import type { FolderServer, ServerPool } from '../src/servers.js';
import type { SpecTree } from '../src/protocol.js';

beforeEach(() => resetRecorded());

const byId = (id: string) => ADAPTERS.find(a => a.id === id)!;
const project: SpecTree = { protocolVersion: 1, specs: [], steering: [], specsDir: '.steno/specs', steeringDir: '.steno/steering' };

/** Just enough of a server pool for the chooser: the servers in `/work/0`, `/work/1`…, lookup by file and the change event. */
function fakePool(...trees: (SpecTree | undefined)[]) {
  const changed = new EventEmitter<FolderServer>();
  const servers = trees.map((tree, i) => ({ folder: folder(`/work/${i}`, i), tree }) as unknown as FolderServer);
  const get = (uri: Uri) => servers.find(s => uri.fsPath.startsWith(`${s.folder.uri.fsPath}/`));
  const pool = { all: () => servers, get, onDidChange: changed.event } as unknown as ServerPool;
  return { pool, servers, fire: () => changed.fire(servers[0]) };
}

/** The agent ids saved per folder, by folder path. */
const savedIds = (state: ReturnType<typeof memento>) =>
  Object.fromEntries(Object.entries((state.values.get(AGENTS_KEY) ?? {}) as Record<string, string>).map(([k, v]) => [Uri.parse(k).fsPath, v]));
const W0 = folder('/work/0', 0);
const W1 = folder('/work/1', 1);

/** Only the codex program on PATH, and the Copilot Chat extension installed. */
const probe: Probe = {
  hasExtension: id => id === 'GitHub.copilot-chat',
  env: { path: '/bin', windows: false },
  exists: p => p === '/bin/codex',
};

describe('pickerItems', () => {
  it('lists the detected adapters in table order, then the clipboard once', () => {
    const others = ADAPTERS.filter(a => a.via !== 'clipboard');
    fc.assert(fc.property(fc.subarray(others.map(a => a.id)), fc.boolean(), (ids, clipboardDetected) => {
      const on = new Set(ids);
      const items = pickerItems(ADAPTERS, a => (a.via === 'clipboard' ? clipboardDetected : on.has(a.id)));
      expect(items.map(a => a.id)).toEqual([...others.filter(a => on.has(a.id)).map(a => a.id), 'clipboard']);
    }));
  });

  it('keeps only the detected adapters whose key is offered, and only the clipboard when none is', () => {
    const all = () => true;
    expect(pickerItems(ADAPTERS, all, ['claude', 'codex']).map(a => a.id)).toEqual(['claude-code', 'claude', 'codex', 'clipboard']);
    expect(pickerItems(ADAPTERS, a => a.id !== 'claude', ['claude']).map(a => a.id)).toEqual(['claude-code', 'clipboard']);
    expect(pickerItems(ADAPTERS, all, []).map(a => a.id)).toEqual(['clipboard']);
  });

  it('gives every adapter but the clipboard a key steno init accepts', () => {
    expect(ADAPTERS.map(a => a.key)).toEqual(['copilot', 'claude', 'claude', 'codex', 'gemini', 'opencode', undefined]);
  });
});

describe('offer', () => {
  it('counts only installed agents as startable, and offers those the project records', () => {
    expect(offer(probe, ['codex', 'gemini'])).toEqual({ startable: ['copilot', 'codex'], offered: ['codex'] });
    expect(offer(probe, undefined)).toEqual({ startable: ['copilot', 'codex'], offered: undefined });
  });
});

describe('Chooser', () => {
  it('shows the logo and "steno: choose agent" with no choice, and the label once one is saved', async () => {
    const { pool } = fakePool(project);
    const chooser = new Chooser(memento(), probe, pool);
    const [item] = recorded.statusItems;
    expect(item.text).toBe('$(steno-logo) steno: choose agent');
    expect(item.command).toBe(CHOOSE_COMMAND);
    expect(chooser.current(W0)).toBeUndefined();
    await chooser.save(W0, byId('codex'));
    expect(chooser.current(W0)).toBe(byId('codex'));
    expect(item.text).toBe('$(steno-logo) steno: Codex CLI (terminal)');
  });

  it('reads the stored id, and counts an id no longer in the table as no choice', () => {
    const { pool } = fakePool(project);
    expect(new Chooser(memento({ [AGENTS_KEY]: { [W0.uri.toString()]: 'gemini' } }), probe, pool).current(W0)).toBe(byId('gemini'));
    expect(new Chooser(memento({ [AGENTS_KEY]: { [W0.uri.toString()]: 'gone-agent' } }), probe, pool).current(W0)).toBeUndefined();
    expect(recorded.statusItems[1].text).toBe('$(steno-logo) steno: choose agent');
  });

  it('saves for one folder and leaves every other folder\'s agent as it was', async () => {
    const state = memento();
    const chooser = new Chooser(state, probe, fakePool(project, project).pool);
    await chooser.save(W0, byId('codex'));
    await chooser.save(W1, byId('copilot'));
    await chooser.save(W0, byId('clipboard'));
    expect(savedIds(state)).toEqual({ '/work/0': 'clipboard', '/work/1': 'copilot' });
    expect(chooser.current(W1)).toBe(byId('copilot'));
    expect(chooser.current(folder('/work/2', 2))).toBeUndefined();
  });

  it('still applies a workspace-wide choice saved before, until a folder saves its own', async () => {
    const state = memento({ [AGENT_KEY]: 'codex' });
    const chooser = new Chooser(state, probe, fakePool(project, project).pool);
    expect(chooser.current(W0)).toBe(byId('codex'));
    expect(chooser.current(W1)).toBe(byId('codex'));
    await chooser.save(W0, byId('copilot'));
    expect(chooser.current(W0)).toBe(byId('copilot'));
    expect(chooser.current(W1)).toBe(byId('codex'));
    expect(state.values.get(AGENT_KEY)).toBe('codex');
  });

  it('shows the status item only while a folder is a steno project, following the pool', () => {
    const { pool, servers, fire } = fakePool(undefined);
    new Chooser(memento(), probe, pool);
    const [item] = recorded.statusItems;
    expect(item.visible).toBe(false);
    (servers[0] as { tree?: SpecTree }).tree = project;
    fire();
    expect(item.visible).toBe(true);
    (servers[0] as { tree?: SpecTree }).tree = { ...project, notSetUp: true };
    fire();
    expect(item.visible).toBe(false);
  });

  it('pick offers the detected adapters and the clipboard, and stores nothing', async () => {
    const state = memento();
    const chooser = new Chooser(state, probe, fakePool(project).pool);
    answers.pick = 'Codex CLI (terminal)';
    expect(await chooser.pick()).toEqual({ adapter: byId('codex'), fallback: false });
    expect(recorded.picks[0].labels).toEqual(['Copilot Chat', 'Codex CLI (terminal)', 'Copy to clipboard']);
    expect(state.values.size).toBe(0);
  });

  it('pick offers only the recorded agents installed here, then the clipboard', async () => {
    const chooser = new Chooser(memento(), probe, fakePool(project).pool);
    await chooser.pick(['codex', 'claude']);
    expect(recorded.picks[0].labels).toEqual(['Codex CLI (terminal)', 'Copy to clipboard']);
  });

  it('pick offers only the clipboard, with the hint naming the installed agents, when no recorded one is installed', async () => {
    const chooser = new Chooser(memento(), probe, fakePool(project).pool);
    answers.pick = 'Copy to clipboard';
    expect(await chooser.pick(['gemini'])).toEqual({ adapter: byId('clipboard'), fallback: true });
    expect(recorded.picks[0].labels).toEqual(['Copy to clipboard']);
    expect(recorded.picks[0].placeHolder).toBe(
      'None of the agents this project records can be started here. Run steno init --agent KEY with one of: copilot, codex');
  });

  it('current drops a saved agent the project does not record or this machine lacks', () => {
    const { pool } = fakePool(project);
    const saved = (id: string) => new Chooser(memento({ [AGENT_KEY]: id }), probe, pool);
    expect(saved('codex').current(W0, ['codex'])).toBe(byId('codex'));
    expect(saved('codex').current(W0, ['copilot'])).toBeUndefined();
    expect(saved('gemini').current(W0, ['gemini'])).toBeUndefined();
    expect(saved('codex').current(W0, undefined)).toBe(byId('codex'));
  });

  it('current keeps a clipboard chosen among other agents, even once a recorded agent is installed', async () => {
    const chooser = new Chooser(memento(), probe, fakePool(project).pool);
    await chooser.save(W0, byId('clipboard'));
    expect(chooser.current(W0, ['codex'])).toBe(byId('clipboard'));
    expect(chooser.current(W0, [])).toBe(byId('clipboard'));
  });

  it('current keeps a clipboard saved as the only choice until the picker offers an agent', async () => {
    const state = memento();
    const chooser = new Chooser(state, probe, fakePool(project).pool);
    await chooser.save(W0, byId('clipboard'), true);
    expect(savedIds(state)).toEqual({ '/work/0': FALLBACK });
    expect(chooser.current(W0, ['gemini'])).toBe(byId('clipboard'));
    expect(chooser.current(W0, ['codex'])).toBeUndefined();
    expect(chooser.current(W0, [])).toBeUndefined();
  });

  it('reads a clipboard saved workspace-wide by an older version as a fallback', () => {
    const chooser = new Chooser(memento({ [AGENT_KEY]: 'clipboard' }), probe, fakePool(project).pool);
    expect(chooser.current(W0, ['gemini'])).toBe(byId('clipboard'));
    expect(chooser.current(W0, ['codex'])).toBeUndefined();
    const none: Probe = { ...probe, hasExtension: () => false, exists: () => false };
    expect(new Chooser(memento({ [AGENT_KEY]: 'clipboard' }), none, fakePool(project).pool).current(W0, [])).toBe(byId('clipboard'));
  });

  it('current keeps a saved agent while the project lists no agents, and offers every installed one', async () => {
    const chooser = new Chooser(memento({ [AGENT_KEY]: 'codex' }), probe, fakePool(project).pool);
    expect(chooser.current(W0, [])).toBe(byId('codex'));
    await chooser.pick([]);
    expect(recorded.picks[0].labels).toEqual(['Copilot Chat', 'Codex CLI (terminal)', 'Copy to clipboard']);
  });

  it('current drops a saved editor extension that is gone even when another adapter with its key is installed', () => {
    const cli: Probe = { ...probe, exists: p => p === '/bin/claude' };
    expect(new Chooser(memento({ [AGENT_KEY]: 'claude-code' }), cli, fakePool(project).pool).current(W0, ['claude'])).toBeUndefined();
    expect(new Chooser(memento({ [AGENT_KEY]: 'claude' }), cli, fakePool(project).pool).current(W0, ['claude'])).toBe(byId('claude'));
  });

  it('stops listening and removes the item on dispose', () => {
    const { pool, fire } = fakePool(project);
    const chooser = new Chooser(memento(), probe, pool);
    chooser.dispose();
    const [item] = recorded.statusItems;
    expect(item.disposed).toBe(true);
    fire();
    setActiveEditor('/work/0/a.md');
    expect(item.visible).toBe(false);
  });
});

describe('the status bar', () => {
  const withAgents = (agents: string[]): SpecTree => ({ ...project, agents });
  const both = () => memento({ [AGENTS_KEY]: { [W0.uri.toString()]: 'codex', [W1.uri.toString()]: 'copilot' } });

  it('shows the agent of the active editor\'s folder and follows the editor as it changes', () => {
    new Chooser(both(), probe, fakePool(project, project).pool);
    const [item] = recorded.statusItems;
    expect(item.text).toBe('$(steno-logo) steno: choose agent');
    setActiveEditor('/work/1/.steno/specs/auth/tasks.md');
    expect(item.text).toBe('$(steno-logo) steno: Copilot Chat');
    setActiveEditor('/work/0/README.md');
    expect(item.text).toBe('$(steno-logo) steno: Codex CLI (terminal)');
    setActiveEditor(undefined);
    expect(item.text).toBe('$(steno-logo) steno: choose agent');
  });

  it('falls back to the only project folder when the active editor is outside every project', () => {
    setActiveEditor('/elsewhere/notes.md');
    new Chooser(both(), probe, fakePool(project, { ...project, notSetUp: true }).pool);
    expect(recorded.statusItems[0].text).toBe('$(steno-logo) steno: Codex CLI (terminal)');
    setActiveEditor('/work/1/a.md');
    expect(recorded.statusItems[0].text).toBe('$(steno-logo) steno: Codex CLI (terminal)');
  });

  it('shows a saved agent the hand-off would use: recorded by its folder and installed here', () => {
    const { pool, servers, fire } = fakePool(withAgents(['codex']));
    new Chooser(memento({ [AGENT_KEY]: 'codex' }), probe, pool);
    const [item] = recorded.statusItems;
    expect(item.text).toBe('$(steno-logo) steno: Codex CLI (terminal)');
    (servers[0] as { tree?: SpecTree }).tree = withAgents(['gemini']);
    fire();
    expect(item.text).toBe('$(steno-logo) steno: choose agent');
    new Chooser(memento({ [AGENT_KEY]: 'gemini' }), probe, fakePool(withAgents(['gemini'])).pool);
    expect(recorded.statusItems[1].text).toBe('$(steno-logo) steno: choose agent');
  });

  it('does not look for installed agents again on an editor switch', () => {
    let looks = 0;
    const counting: Probe = { ...probe, hasExtension: id => { looks++; return probe.hasExtension(id); } };
    new Chooser(memento({ [AGENT_KEY]: 'codex' }), counting, fakePool(withAgents(['codex'])).pool);
    const before = looks;
    setActiveEditor('/work/0/a.md');
    setActiveEditor(undefined);
    expect(looks).toBe(before);
    expect(recorded.statusItems[0].text).toBe('$(steno-logo) steno: Codex CLI (terminal)');
  });
});

describe('steno.agent.choose', () => {
  const setUp = (state = memento(), ...trees: SpecTree[]) => {
    const chooser = new Chooser(state, probe, fakePool(...(trees.length ? trees : [project])).pool);
    registerChooser(chooser);
    return { state, run: () => handlers.get(CHOOSE_COMMAND)!() };
  };

  it('picks and saves the choice for the only project folder', async () => {
    const { state, run } = setUp();
    answers.pick = 'Copilot Chat';
    await run();
    expect(savedIds(state)).toEqual({ '/work/0': 'copilot' });
    expect(recorded.statusItems[0].text).toBe('$(steno-logo) steno: Copilot Chat');
  });

  it('takes the active editor\'s folder and offers that folder\'s recorded agents', async () => {
    const { state, run } = setUp(memento(), { ...project, agents: ['copilot'] }, { ...project, agents: ['codex'] });
    setActiveEditor('/work/1/a.md');
    answers.pick = 'Codex CLI (terminal)';
    await run();
    expect(recorded.picks.map(p => p.labels)).toEqual([['Codex CLI (terminal)', 'Copy to clipboard']]);
    expect(savedIds(state)).toEqual({ '/work/1': 'codex' });
  });

  it('asks which project folder first when the status bar speaks for none', async () => {
    const { state, run } = setUp(memento(), project, { ...project, agents: ['codex'] });
    answers.pick = ['1', 'Codex CLI (terminal)'];
    await run();
    expect(recorded.picks.map(p => p.labels)).toEqual([['0', '1'], ['Codex CLI (terminal)', 'Copy to clipboard']]);
    expect(savedIds(state)).toEqual({ '/work/1': 'codex' });
  });

  it('saves nothing when the folder or the agent pick is dismissed', async () => {
    const { state, run } = setUp(memento({ [AGENT_KEY]: 'claude' }), project, project);
    await run();
    expect(recorded.picks).toHaveLength(1);
    setActiveEditor('/work/0/a.md');
    await run();
    expect(recorded.picks).toHaveLength(2);
    expect(state.values.get(AGENTS_KEY)).toBeUndefined();
    expect(state.values.get(AGENT_KEY)).toBe('claude');
  });

  it('saves the clipboard as a fallback when it was the only agent offered', async () => {
    const { state, run } = setUp(memento(), { ...project, agents: ['gemini'] });
    answers.pick = 'Copy to clipboard';
    await run();
    expect(recorded.picks.map(p => p.labels)).toEqual([['Copy to clipboard']]);
    expect(savedIds(state)).toEqual({ '/work/0': FALLBACK });
  });

  it('stops at the trust guard in Restricted Mode, before any pick', async () => {
    const { state, run } = setUp();
    workspace.isTrusted = false;
    answers.pick = 'Copilot Chat';
    await run();
    expect(recorded.warning).toEqual(['Choosing a coding agent needs a trusted workspace']);
    expect(recorded.picks).toEqual([]);
    expect(state.values.size).toBe(0);
  });
});

describe('hostProbe', () => {
  it('asks the editor for extensions and reads PATH when asked', () => {
    installed.add('anthropic.claude-code');
    const p = hostProbe();
    expect(p.hasExtension('anthropic.claude-code')).toBe(true);
    expect(p.hasExtension('GitHub.copilot-chat')).toBe(false);
    expect(p.env.path).toBe(process.env.PATH ?? '');
  });
});
