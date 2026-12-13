// What the extension says about steno's versions: the agents' `steno`, checked only in a trusted workspace, and each
// folder's skills, checked with the bundled CLI once its server reports it set up.
import { describe, it, expect, beforeEach } from 'vitest';
import type { AgentSteno } from '@steno/host';
import type { CliExit, RunCli } from '@steno/core/host';
import { answers, folder, recorded, resetRecorded, trustGranted, workspace } from './vscode-stub.js';
import type { SpecTree } from '../src/protocol.js';
import { ServerPool, type CreateClient } from '../src/servers.js';
import { editorEnv, registerUpdates } from '../src/updates.js';

beforeEach(() => resetRecorded());

const settle = () => new Promise(resolve => setTimeout(resolve, 0));

/** A pool whose clients do nothing, so a test sets each folder's tree itself. */
function pool(): ServerPool {
  const create: CreateClient = () => ({
    start: async () => {}, stop: async () => {}, sendRequest: async <T>() => undefined as T, onNotification: () => ({ dispose: () => {} }),
  });
  return new ServerPool('/server', create);
}
const SET_UP = { protocolVersion: 1, specs: [], steering: [] } as unknown as SpecTree;
const NOT_SET_UP = { ...SET_UP, notSetUp: true } as unknown as SpecTree;

/** A bundled CLI that answers each check with the next of `checks` and a refresh with `refreshed`, recording each run. */
function cli(checks: object[][] = [], refreshed: { code: number; json: object } = { code: 0, json: { updated: [], updates: [] } }) {
  const runs: string[][] = [];
  const run: RunCli = async (args): Promise<CliExit> => {
    runs.push(args.slice(3));
    if (args.includes('--check')) return { code: 0, stdout: JSON.stringify({ updated: [], updates: checks.shift() ?? [] }), stderr: '' };
    return { code: refreshed.code, stdout: JSON.stringify(refreshed.json), stderr: '' };
  };
  return { run, runs };
}

const matching = async (bundled: string): Promise<AgentSteno> => ({ found: true, protocol: 1, version: bundled, matches: true, bundled });

describe("the agents' steno", () => {
  const missing = (bundled: string): Promise<AgentSteno> => Promise.resolve({ found: false, matches: false, bundled });

  it('takes the PATH the editor\'s terminals inherit, with PATHEXT and the platform', () => {
    expect(editorEnv({ Path: 'C:\\bin', PATHEXT: '.CMD' }, 'win32')).toEqual({ path: 'C:\\bin', pathExt: '.CMD', windows: true });
    expect(editorEnv({ PATH: '/usr/bin' }, 'linux')).toEqual({ path: '/usr/bin', pathExt: undefined, windows: false });
  });

  it('warns with the bundled version and copies its install command when asked', async () => {
    answers.message = 'Copy install command';
    registerUpdates(pool(), '/cli', '0.2.0', { checkAgentSteno: missing, run: cli().run });
    await settle();
    expect(recorded.warning).toEqual(['Your coding agents have no steno command. This extension bundles 0.2.0. Install it: npm install -g steno-spec@0.2.0']);
    expect(recorded.clipboard).toEqual(['npm install -g steno-spec@0.2.0']);
  });

  it('says nothing when the agents\' steno matches', async () => {
    registerUpdates(pool(), '/cli', '0.2.0', { checkAgentSteno: matching, run: cli().run });
    await settle();
    expect(recorded.warning).toEqual([]);
  });

  it('runs nothing from PATH in Restricted Mode, and checks once trust is granted', async () => {
    workspace.isTrusted = false;
    let checks = 0;
    const disposables = registerUpdates(pool(), '/cli', '0.2.0', { checkAgentSteno: bundled => { checks++; return missing(bundled); }, run: cli().run });
    await settle();
    expect(checks).toBe(0);
    expect(recorded.warning).toEqual([]);
    workspace.isTrusted = true;
    trustGranted.fire();
    await settle();
    expect(checks).toBe(1);
    expect(recorded.warning).toHaveLength(1);
    for (const d of disposables) d.dispose();
  });
});

describe("each folder's skills", () => {
  const outdated = { kind: 'skills-outdated', message: 'm', command: 'steno update', skills: ['steno-run'] };

  it('checks a folder once its server reports it set up, and only once', async () => {
    const p = pool();
    const c = cli([[outdated]]);
    registerUpdates(p, '/cli', '0.2.0', { checkAgentSteno: matching, run: c.run });
    await p.start(folder('/work/app'));
    const [server] = p.all();
    p.setTree(server, NOT_SET_UP);
    await settle();
    expect(c.runs).toEqual([]);
    p.setTree(server, SET_UP);
    p.setTree(server, SET_UP);
    await settle();
    expect(c.runs).toEqual([['update', '--check']]);
    expect(recorded.warning).toEqual(['steno skills in this project are out of date (steno-run).']);
  });

  it('refreshes when asked, says what it updated, and checks again', async () => {
    answers.message = 'Refresh skills';
    const p = pool();
    const c = cli([[outdated], []], { code: 0, json: { updated: ['steno-run'], updates: [] } });
    registerUpdates(p, '/cli', '0.2.0', { checkAgentSteno: matching, run: c.run });
    await p.start(folder('/work/app'));
    p.setTree(p.all()[0], SET_UP);
    await settle(); await settle();
    expect(c.runs).toEqual([['update', '--check'], ['update'], ['update', '--check']]);
    expect(recorded.info).toEqual(['Updated the steno skills: steno-run.']);
  });

  it('names edited skills and the command that overwrites them when a refresh is refused', async () => {
    answers.message = 'Refresh skills';
    const p = pool();
    const refusal = {
      protocolVersion: 1, code: 'failed', message: 'skills edited', reason: 'edited-skills',
      findings: [{ file: '.agents/skills/steno-run', line: 1, severity: 'error', rule: 'skills/edited', message: 'edited' }],
    };
    registerUpdates(p, '/cli', '0.2.0', { checkAgentSteno: matching, run: cli([[outdated]], { code: 1, json: refusal }).run });
    await p.start(folder('/work/app'));
    p.setTree(p.all()[0], SET_UP);
    await settle(); await settle();
    expect(recorded.warning.at(-1)).toBe('These steno skills were edited since steno installed them: .agents/skills/steno-run. Run `npx steno-spec@0.2.0 update --force` to overwrite them with this extension\'s skills.');
  });

  it('refreshes nothing in Restricted Mode', async () => {
    answers.message = 'Refresh skills';
    workspace.isTrusted = false;
    const p = pool();
    const c = cli([[outdated]]);
    registerUpdates(p, '/cli', '0.2.0', { checkAgentSteno: matching, run: c.run });
    await p.start(folder('/work/app'));
    p.setTree(p.all()[0], SET_UP);
    await settle();
    expect(c.runs).toEqual([['update', '--check']]);
    expect(recorded.warning).toContain('Refreshing the steno skills needs a trusted workspace');
  });

  it('sends a project from a newer steno to the Marketplace or Open VSX, naming the folder when the window has several', async () => {
    const p = pool();
    registerUpdates(p, '/cli', '0.2.0', { checkAgentSteno: matching, run: cli([[], [{ kind: 'cli-older-than-skills', message: 'm', command: 'c' }]]).run });
    await p.start(folder('/work/a'));
    await p.start(folder('/work/b', 1));
    p.setTree(p.all()[0], SET_UP);
    await settle();
    p.setTree(p.all()[1], SET_UP);
    await settle();
    expect(recorded.warning).toEqual(['b: This project\'s skills come from a newer steno. Update the steno extension from the Visual Studio Marketplace or Open VSX.']);
  });
});
