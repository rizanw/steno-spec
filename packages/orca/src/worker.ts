// The plugin's worker: Orca starts it on the panel's first request and passes it the host API. Every request goes
// through `dispatch`, so a request type with no handler fails to compile instead of failing in Orca.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Disposable, OrcaWorkerApi, PanelRequestContext } from 'orca/worker';
import type { UpdateFinding } from '@steno/core';
import { checkSkills, type RunCli } from '@steno/core/host';
import { createPool, watchSkills, type AgentSteno, type ServerPool } from '@steno/host';
import { REQUEST_TYPES, type ActResult, type InputOf, type RequestOf, type RequestType, type Responses, type Snapshot } from './shared/messages.js';
import { buildSnapshot, streamSnapshots } from './worker/snapshot.js';
import { applyChange, changeOf, CHANGES, type Change, type ChangeRequest } from './worker/changes.js';
import { bundledCli, createSpec, refreshWorktreeSkills, setUpChoices, setUpWorktree } from './worker/create.js';
import { initHint } from '@steno/core/host';
import { launchable } from './worker/agents.js';
import { copyText, type Copy } from './worker/clipboard.js';
import { HANDOFF_ACTIONS, handoffFor, launch, nothingToHandOff, promptFor, runningAgents, sendTo, WAIT } from './worker/handoff.js';
import { openRow } from './worker/open.js';
import { checkAgentSteno, UNCHECKED } from './worker/agent-steno.js';
import { handoffRoute, saveAgent, savedAgent } from './worker/default-agent.js';
import { trackWorktree, type Active, type Orca } from './worker/worktree.js';

export type Handlers = { [T in RequestType]: (request: RequestOf<T>, context?: PanelRequestContext) => Promise<Responses[T]> };

export function dispatch<T extends RequestType>(handlers: Handlers, request: RequestOf<T>, context?: PanelRequestContext): Promise<Responses[T]> {
  return (handlers[request.type] as Handlers[T])(request, context);
}

const EMPTY: Snapshot = { specRows: [], steeringRows: [], server: 'starting', agentSteno: UNCHECKED, updates: [] };

/** Answers that keep the panel drawable until the real handlers land. */
export function stubHandlers(): Handlers {
  return {
    'steno.panel': async () => EMPTY,
    'steno.recheck': async () => EMPTY,
    'steno.act': async () => ({ nothing: 'steno is not ready yet.' }),
    'steno.submit': async () => ({ nothing: 'steno is not ready yet.' }),
  };
}

/**
 * A value as Orca accepts it across the panel bridge. Orca refuses a whole answer or post that holds an `undefined`,
 * where JSON would just leave the field out, and core's rows leave optional fields `undefined`: without this, every
 * steno project's panel fails to load while a folder that is not one still draws.
 */
export function plain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Registers one Orca handler per request type, each rebuilding the request from its name and input. */
export function answer(orca: Pick<OrcaWorkerApi, 'panels'>, handlers: Handlers): void {
  for (const type of REQUEST_TYPES) {
    orca.panels.handle(type, async (input: unknown, context: PanelRequestContext) =>
      plain(await dispatch(handlers, { ...(input as InputOf<typeof type> | undefined), type } as RequestOf<typeof type>, context)));
  }
}

/**
 * The handlers for the focused worktree: its servers come from `pool`, `run` starts the bundled CLI, and every change
 * to it is posted to the open panels whole. `check` finds the agents' `steno`, each time the worktree changes and on
 * the panel's Re-check. The worktree's skills are checked once its server first reports it set up, and again after a
 * Set Up or a Refresh skills. Requests that have no real handler yet keep their stub answer. A skill call that cannot be
 * typed into its agent is given to `copy`; without it nothing is copied, so tests leave the clipboard alone.
 */
export function liveHandlers(
  orca: Orca & Pick<OrcaWorkerApi, 'panels' | 'log'>, pool: ServerPool, run: RunCli, check: () => Promise<AgentSteno> = () => checkAgentSteno(),
  copy?: Copy,
): { handlers: Handlers } & Disposable {
  let active: Active | undefined;
  let stream: AbortController | undefined;
  let refresh = () => {};
  // the last change steno refused, drawn in every snapshot until another change runs or the worktree changes
  let failure: unknown;
  let found = UNCHECKED;
  const agentSteno = () => found;
  // Only the latest check's answer is kept: a slow one started before a Re-check must not bring an old warning back.
  let checks = 0;
  const recheck = async () => {
    const mine = ++checks;
    const result = await check().catch(() => UNCHECKED);
    if (mine !== checks) return;
    found = result;
    refresh();
  };
  // what is out of date in the active worktree's skills; as with the agents' `steno`, only the latest check counts
  let updates: UpdateFinding[] = [];
  let skillChecks = 0;
  const checkSkillsOf = async (at: Active) => {
    const mine = ++skillChecks;
    const outcome = await checkSkills(run, at.folder);
    if (mine !== skillChecks || active !== at) return;
    if (!outcome.ok) orca.log(`steno: checking the skills failed: ${outcome.error.message}${outcome.log ? `\n${outcome.log}` : ''}`);
    updates = outcome.ok ? outcome.value.updates : [];
    refresh();
  };
  // the active worktree's saved agent, read when the worktree changes and kept current by every save
  let defaultAgent: string | undefined;
  const withAgent = (snapshot: Snapshot): Snapshot => (defaultAgent ? { ...snapshot, defaultAgent } : snapshot);
  // the agents the focused worktree's config lists; `undefined` until its tree arrives
  const recorded = (at: Active | undefined = active) => at?.server.tree?.agents;
  // Each load is numbered, and so is every save and worktree switch: a slower, older read must not draw an agent a
  // newer config already dropped, nor undo an agent the user saved while it was still in flight.
  let loads = 0;
  const setAgent = (agent: string | undefined) => { loads++; defaultAgent = agent; refresh(); };
  const loadAgent = async (folder: string) => {
    const mine = ++loads;
    const agent = await savedAgent(orca, folder, recorded());
    if (mine !== loads || active?.folder !== folder) return;
    defaultAgent = agent;
    refresh();
  };
  const post = (snapshot: Snapshot) => orca.panels.post('snapshot', plain({ type: 'snapshot', snapshot: withAgent(snapshot) }));
  const tracker = trackWorktree(orca, pool, next => {
    stream?.abort();
    stream = undefined;
    refresh = () => {};
    failure = undefined;
    loads++;
    defaultAgent = undefined;
    updates = [];
    skillChecks++;
    active = next;
    // a panel left drawing the previous worktree would offer actions on files that are no longer focused
    if (!next) { post(EMPTY); return; }
    stream = new AbortController();
    ({ refresh } = streamSnapshots(next, post, stream.signal, { agentSteno, failure: () => failure, updates: () => updates, log: line => orca.log(line) }));
    // a worktree that is not set up has no skills to check; the check runs when it becomes set up
    let setUp = false;
    const followSetUp = () => {
      const now = next.server.tree !== undefined && !next.server.tree.notSetUp;
      if (now && !setUp) void checkSkillsOf(next);
      if (!now && setUp) { updates = []; skillChecks++; }
      setUp = now;
    };
    const offSetUp = next.server.onChange(followSetUp);
    stream.signal.addEventListener('abort', offSetUp, { once: true });
    followSetUp();
    // the server does not watch `.agents/`, so a `steno update` run in a terminal or by an agent is only seen here
    watchSkills(next.folder, () => { if (setUp) void checkSkillsOf(next); }, stream.signal);
    // a steno installed since the last worktree, or a PATH changed with it, shows on the next focus
    void recheck();
    void loadAgent(next.folder);
    // the Agent line follows the config: an agent dropped from `agents:` stops showing as the saved one
    let seen = JSON.stringify(recorded(next));
    const offAgent = next.server.onChange(() => {
      const now = JSON.stringify(recorded(next));
      if (now !== seen) { seen = now; void loadAgent(next.folder); }
    });
    stream.signal.addEventListener('abort', offAgent, { once: true });
  });
  // what the panel says when the config records no agent Orca can start; Orca has no clipboard to fall back on
  const noAgent = () => ({ nothing: initHint(launchable()) });
  const current = async () => (active ? withAgent(await buildSnapshot(active, agentSteno(), failure, updates)) : EMPTY);
  const rowAt = async (at: Active, key: string | undefined) => {
    const { specRows, steeringRows } = await buildSnapshot(at, agentSteno());
    return [...specRows, ...steeringRows].find(r => r.key === key);
  };
  const change = async (at: Active, req: ChangeRequest | undefined): Promise<ActResult> => {
    if (!req) return { nothing: 'That row does not offer this action any more.' };
    const result = await applyChange(orca, at.server, req);
    failure = 'refusal' in result ? result.refusal : undefined;
    refresh();
    return result;
  };
  const stub = stubHandlers();
  return {
    handlers: {
      ...stub,
      'steno.panel': current,
      'steno.recheck': async () => { await recheck(); return current(); },
      'steno.act': async request => {
        const { action } = request;
        if (action !== 'restart' && action !== 'open' && action !== 'newSpec' && action !== 'setUp' && action !== 'chooseAgent' && action !== 'refreshSkills'
          && !CHANGES.includes(action) && !HANDOFF_ACTIONS.includes(action)) {
          return stub['steno.act'](request);
        }
        if (!active) return { nothing: 'No worktree is focused.' };
        // the CLI runs only once the form is submitted, so a cancelled form creates nothing
        if (action === 'newSpec') {
          const choices = launchable(recorded());
          // "I do" still works with no agent, so the form opens and says which agent to set up
          return choices.length ? { form: 'newSpec', choices } : { form: 'newSpec', choices, hint: noAgent().nothing };
        }
        if (action === 'setUp') return setUpChoices(orca, active, run);
        if (action === 'chooseAgent') {
          const choices = launchable(recorded());
          return choices.length ? { form: 'defaultAgent', choices } : noAgent();
        }
        if (action === 'refreshSkills') {
          const at = active;
          const result = await refreshWorktreeSkills(orca, at, run);
          // a refused refresh wrote nothing, but checking again keeps the notice true to the files
          void checkSkillsOf(at);
          return result;
        }
        if (HANDOFF_ACTIONS.includes(action)) {
          const handoff = handoffFor(await rowAt(active, request.key), action);
          if (!handoff) return { nothing: 'That row does not offer this action any more.' };
          // said before the pick, so the user is not asked for an agent that would get nothing to do
          if (promptFor(handoff, 'plain') === undefined) return nothingToHandOff(orca);
          const offered = launchable(recorded());
          if (!offered.length) return noAgent();
          const saved = await savedAgent(orca, active.folder, recorded());
          // a running agent the project does not record is no more offered than one steno would start
          const running = (await runningAgents(orca, active.workspaceId)).filter(r => offered.includes(r.agent));
          const route = handoffRoute(saved, running);
          if (route === 'pick') return { form: 'agentPick', key: request.key, choices: offered, running };
          if (route === 'runningPick') return { form: 'agentPick', key: request.key, choices: [saved!], running: running.filter(r => r.agent === saved) };
          const started = await launch(orca, active.workspaceId, handoff, saved!, WAIT, copy);
          return 'launched' in started ? { done: true } : started;
        }
        if (action === 'open') return openRow(orca, active, await rowAt(active, request.key));
        // reopening undoes a step taken on purpose, so it waits for the panel's Confirm
        if (action === 'reopen' || action === 'reopenSpec') {
          return changeOf(await rowAt(active, request.key), action) ? { form: 'reopenConfirm', key: request.key } : change(active, undefined);
        }
        if (action !== 'restart') return change(active, changeOf(await rowAt(active, request.key), action as Change));
        // the restarted server reports its new state through `onChange`, which the stream posts
        pool.restart(active.folder);
        return { done: true };
      },
      'steno.submit': async request => {
        if (!active) return { nothing: 'No worktree is focused.' };
        if (request.form === 'agentPick') {
          const { action = '', agent, terminal } = request.answers;
          const handoff = handoffFor(await rowAt(active, request.key), action);
          if (!handoff) return { nothing: 'That row does not offer this action any more.' };
          // checked again here: a pick made before the config changed, or crafted, must not start an unrecorded agent
          const offered = launchable(recorded());
          if (agent && !offered.includes(agent)) return { nothing: `This project does not record ${agent}.` };
          // checked before the pick is saved, so a refused hand-off leaves the worktree's agent as it was
          const target = terminal ? (await runningAgents(orca, active.workspaceId)).find(r => r.terminalId === terminal) : undefined;
          if (target && !offered.includes(target.agent)) return { nothing: `This project does not record ${target.agent}.` };
          // the first pick in a worktree becomes its agent, as the VS Code extension saves the first one it is given
          if (agent && await savedAgent(orca, active.folder, recorded()) === undefined) {
            await saveAgent(orca, active.folder, agent).catch(() => undefined);
            setAgent(agent);
          }
          if (terminal) {
            const sent = await sendTo(orca, active.workspaceId, terminal, handoff, copy);
            return 'sent' in sent ? { done: true } : sent;
          }
          if (!agent) return { nothing: 'No agent was picked.' };
          const started = await launch(orca, active.workspaceId, handoff, agent, WAIT, copy);
          return 'launched' in started ? { done: true } : started;
        }
        if (request.form === 'defaultAgent') {
          const { agent = '' } = request.answers;
          if (!launchable(recorded()).length) return noAgent();
          if (!launchable(recorded()).includes(agent)) return { nothing: `Orca cannot start ${agent || 'that agent'} for this project.` };
          await saveAgent(orca, active.folder, agent);
          setAgent(agent);
          return { done: true };
        }
        const { writer, agent } = request.answers;
        if (request.form === 'newSpec' && writer === 'agent' && agent && !launchable(recorded()).includes(agent)) {
          return { nothing: `This project does not record ${agent}.` };
        }
        if (request.form === 'newSpec' || request.form === 'setUp') {
          const result = request.form === 'newSpec'
            ? await createSpec(orca, active, run, request.answers, undefined, copy)
            : await setUpWorktree(orca, active, run, request.answers);
          if (request.form === 'setUp') void checkSkillsOf(active);
          refresh();
          return result;
        }
        const row = await rowAt(active, request.key);
        return change(active, changeOf(row, row?.kind === 'task' ? 'reopen' : 'reopenSpec'));
      },
    },
    dispose() { stream?.abort(); tracker.dispose(); },
  };
}

let running: Disposable | undefined;

export default function activate(orca: OrcaWorkerApi): void {
  // build.mjs copies the bundled language server and CLI to vendor/ beside this file
  const vendor = join(dirname(fileURLToPath(import.meta.url)), 'vendor');
  const pool = createPool({ source: { files: vendor }, log: line => orca.log(line) });
  const live = liveHandlers(orca, pool, bundledCli({ files: vendor }), undefined, copyText);
  answer(orca, live.handlers);
  running = { dispose() { live.dispose(); pool.dispose(); } };
}

export function deactivate(): void {
  running?.dispose();
  running = undefined;
}
