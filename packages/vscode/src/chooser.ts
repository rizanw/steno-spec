// Remembers which coding agent each project folder hands work to, and shows the one for the folder in view in the
// status bar whenever one of the open folders is a steno project. Clicking the status bar item picks a different one.
import { existsSync } from 'node:fs';
import * as vscode from 'vscode';
import { initHint, keepSaved, offeredKeys } from '@steno/core/host';
import { ADAPTERS, detected, type AgentAdapter, type Probe } from './agents.js';
import type { SpecTree } from './protocol.js';
import type { FolderServer, ServerPool } from './servers.js';
import { hasProject } from './tree.js';
import { guard } from './trust.js';

/**
 * The workspace-wide agent id older versions saved in workspaceState. It is still read for a folder with no entry of
 * its own, so a workspace that chose an agent before keeps it; nothing writes it any more.
 */
export const AGENT_KEY = 'steno.agent';
/** Where each project folder's agent is stored in workspaceState: folder URI → adapter id. */
export const AGENTS_KEY = 'steno.agents';
export const CHOOSE_COMMAND = 'steno.agent.choose';

/**
 * The agents to offer: the installed ones whose key is in `offered`, in table order, with the clipboard always last.
 * With `offered` undefined (the project's agents are not known yet) every installed agent is offered.
 */
export function pickerItems(adapters: readonly AgentAdapter[], isDetected: (a: AgentAdapter) => boolean, offered?: string[]): AgentAdapter[] {
  const clipboard = adapters.filter(a => a.via === 'clipboard');
  const shown = (a: AgentAdapter) => a.via !== 'clipboard' && isDetected(a) && (offered === undefined || (a.key !== undefined && offered.includes(a.key)));
  return [...adapters.filter(shown), ...clipboard.slice(0, 1)];
}

/**
 * The keys of the agents installed here, and which of them `recorded` offers. Only installed agents count as
 * startable, so the hint never tells the user to set up an agent this machine cannot run.
 */
export function offer(probe: Probe, recorded: string[] | undefined): { startable: string[]; offered: string[] | undefined } {
  const startable = [...new Set(ADAPTERS.filter(a => a.key !== undefined && detected(a, probe)).map(a => a.key!))];
  return { startable, offered: offeredKeys(recorded, startable) };
}

/** The real editor and machine, for detecting agents. PATH is read fresh each time, so an agent installed later is found. */
export function hostProbe(): Probe {
  return {
    hasExtension: id => vscode.extensions.getExtension(id) !== undefined,
    get env() { return { path: process.env.PATH ?? '', pathExt: process.env.PATHEXT, windows: process.platform === 'win32' }; },
    exists: existsSync,
  };
}

const isProject = (s: FolderServer) => s.tree !== undefined && s.tree.notSetUp !== true;

export class Chooser implements vscode.Disposable {
  private readonly item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left);
  private readonly watch: vscode.Disposable[];

  constructor(private readonly state: vscode.Memento, private readonly probe: Probe, private readonly pool: ServerPool) {
    this.item.name = 'steno agent';
    this.item.tooltip = 'The coding agent steno hands work to from this project folder: click to change it';
    this.item.command = CHOOSE_COMMAND;
    this.update();
    this.watch = [pool.onDidChange(() => this.update()), vscode.window.onDidChangeActiveTextEditor(() => this.update())];
  }

  /** The adapter saved for `folder`, or the old workspace-wide one when the folder has none of its own. */
  private saved(folder: vscode.WorkspaceFolder): AgentAdapter | undefined {
    const map = this.state.get<Record<string, string>>(AGENTS_KEY) ?? {};
    const key = folder.uri.toString();
    const id = Object.hasOwn(map, key) ? map[key] : this.state.get<string>(AGENT_KEY);
    return ADAPTERS.find(a => a.id === id);
  }

  /**
   * The agent saved for `folder`, or `undefined` if none was picked yet, the saved one no longer exists, or `recorded`
   * (the folder's agents) leaves it out of the picker. The clipboard is always kept.
   */
  current(folder: vscode.WorkspaceFolder, recorded?: string[]): AgentAdapter | undefined {
    const saved = this.saved(folder);
    if (!saved || saved.key === undefined || recorded === undefined) return saved;
    return keepSaved(saved.key, offer(this.probe, recorded).offered) === undefined ? undefined : saved;
  }

  /**
   * Asks the user to pick an agent among those `recorded` lists. It doesn't save anything, so the caller can still
   * back out of its own prompts. With no recorded agent installed here, only the clipboard is offered and the
   * placeholder says which agent to set up.
   */
  async pick(recorded?: string[]): Promise<AgentAdapter | undefined> {
    const { startable, offered } = offer(this.probe, recorded);
    const items = pickerItems(ADAPTERS, a => detected(a, this.probe), offered).map(adapter => ({
      label: adapter.label,
      description: adapter.fillOnly ? 'fills the chat input; you press Enter' : undefined,
      adapter,
    }));
    const chosen = await vscode.window.showQuickPick(items, {
      title: 'Choose the coding agent steno hands work to',
      placeHolder: offered?.length === 0 ? initHint(startable) : 'Only the agents found in this editor and on PATH are listed',
    });
    return chosen?.adapter;
  }

  /** Saves the agent for `folder` alone, leaving every other folder's choice as it is, and updates the status bar. */
  async save(folder: vscode.WorkspaceFolder, a: AgentAdapter): Promise<void> {
    const map = this.state.get<Record<string, string>>(AGENTS_KEY) ?? {};
    await this.state.update(AGENTS_KEY, { ...map, [folder.uri.toString()]: a.id });
    this.update();
  }

  /** The project folder the status bar speaks for: the active editor's, else the only one; none when that is unclear. */
  shown(): FolderServer | undefined {
    const uri = vscode.window.activeTextEditor?.document.uri;
    const active = uri ? this.pool.get(uri) : undefined;
    if (active && isProject(active)) return active;
    const projects = this.pool.all().filter(isProject);
    return projects.length === 1 ? projects[0] : undefined;
  }

  /** The project folders, for the command to ask among when the status bar speaks for none. */
  projects(): FolderServer[] {
    return this.pool.all().filter(isProject);
  }

  private update(): void {
    // Judged by the folder's recorded list alone: the status bar refreshes on every editor switch, too often to
    // read PATH, so whether the agent is installed is left to the hand-off.
    const server = this.shown();
    const saved = server && this.saved(server.folder);
    const chosen = saved && (saved.key === undefined || keepSaved(saved.key, server.tree?.agents) !== undefined) ? saved : undefined;
    // the logo is the `steno-logo` icon the manifest contributes from media/steno-icons.woff
    this.item.text = `$(steno-logo) steno: ${chosen ? chosen.label : 'choose agent'}`;
    if (hasProject(this.pool.all())) this.item.show();
    else this.item.hide();
  }

  dispose(): void {
    for (const w of this.watch) w.dispose();
    this.item.dispose();
  }
}

/**
 * The command behind the status bar item: check workspace trust, take the status bar's folder or ask which project
 * folder, then let the user pick an agent among that folder's and save it for that folder.
 */
export function registerChooser(chooser: Chooser): vscode.Disposable {
  return vscode.commands.registerCommand(CHOOSE_COMMAND, async () => {
    if (!(await guard('Choosing a coding agent'))) return;
    const server = chooser.shown() ?? (await askFolder(chooser.projects()));
    if (!server) return;
    const a = await chooser.pick(server.tree?.agents);
    if (a) await chooser.save(server.folder, a);
  });
}

async function askFolder(servers: FolderServer[]): Promise<FolderServer | undefined> {
  if (servers.length === 0) return undefined;
  const chosen = await vscode.window.showQuickPick(servers.map(server => ({ label: server.folder.name, description: server.folder.uri.fsPath, server })), {
    title: 'Choose the project folder whose coding agent to change',
  });
  return chosen?.server;
}
