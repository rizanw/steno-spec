// What the extension says about steno's own versions. Once per window: the `steno` the coding agents would run, which
// may be missing or older than the CLI the extension bundles. Finding it runs a program from PATH, so it waits for
// workspace trust: `bundled.ts` promises that a Restricted Mode workspace runs only what shipped. Per folder: whether
// its skills are out of date, or come from a newer steno, asked of the bundled CLI, which writes nothing to answer.
// Refreshing them writes files, so it asks for trust too.
import * as vscode from 'vscode';
import { agentStenoWarning, checkSkills, installCommand, refreshedMessage, refreshRefusal, refreshSkills, skillsNotices, type Env, type RunCli } from '@steno/core/host';
import { checkAgentSteno as check, type AgentSteno } from '@steno/host';
import { bundledCli } from './new-spec.js';
import type { FolderServer, ServerPool } from './servers.js';
import { COPY_INSTALL } from './setup.js';
import { guard, whenTrusted } from './trust.js';

export const REFRESH_SKILLS = 'Refresh skills';

/** The PATH the agents run with: the editor's, which its terminals inherit. Windows may spell it `Path`. */
export function editorEnv(env: Record<string, string | undefined> = process.env, platform: string = process.platform): Env {
  return { path: env.PATH ?? env.Path ?? '', pathExt: env.PATHEXT, windows: platform === 'win32' };
}

/** Warn when the agents' `steno` does not match, offering to copy the command that installs the bundled version. */
export async function warnAgentSteno(found: AgentSteno): Promise<void> {
  const warning = agentStenoWarning(found, 'vscode');
  if (!warning) return;
  const choice = await vscode.window.showWarningMessage(warning, COPY_INSTALL);
  if (choice === COPY_INSTALL) await vscode.env.clipboard.writeText(installCommand(found.bundled));
}

/** Whether the folder's server has reported a set-up project; a stopped server keeps the tree it last reported. */
const isSetUp = (server: FolderServer) => server.tree !== undefined && server.tree.notSetUp !== true;

/**
 * Checks each folder's skills when its server first reports it set up, which covers a Set Up run from the editor, and
 * again after a refresh. A folder closed and opened again is checked again.
 */
export class SkillsNotices implements vscode.Disposable {
  private readonly setUp = new Set<string>();
  private readonly listening: vscode.Disposable;

  constructor(private readonly pool: ServerPool, private readonly run: RunCli, private readonly bundled: string) {
    this.listening = pool.onDidChange(server => this.follow(server));
    for (const server of pool.all()) this.follow(server);
  }

  private follow(server: FolderServer): void {
    const key = server.folder.uri.toString();
    const known = this.pool.all().includes(server);
    if (known && isSetUp(server)) {
      if (this.setUp.has(key)) return;
      this.setUp.add(key);
      void this.check(server);
    } else if (!known || server.tree?.notSetUp) {
      this.setUp.delete(key);
    }
  }

  /** The folder's name before a notice when the window has several, so the user knows which project it means. */
  private named(server: FolderServer, text: string): string {
    return this.pool.all().length > 1 ? `${server.folder.name}: ${text}` : text;
  }

  /** Ask the bundled CLI what is out of date and show a notice for each finding; a failed check goes to the log. */
  async check(server: FolderServer): Promise<void> {
    const outcome = await checkSkills(this.run, server.folder.uri.fsPath);
    if (!outcome.ok) {
      server.client.outputChannel?.appendLine(`checking the skills failed: ${outcome.error.message}${outcome.log ? `\n${outcome.log}` : ''}`);
      return;
    }
    await Promise.all(skillsNotices(outcome.value.updates, 'vscode', this.bundled).map(async notice => {
      if (!notice.refresh) { await vscode.window.showWarningMessage(this.named(server, notice.text)); return; }
      const choice = await vscode.window.showWarningMessage(this.named(server, notice.text), REFRESH_SKILLS);
      if (choice === REFRESH_SKILLS) await this.refresh(server);
    }));
  }

  /** Reinstall the folder's skills from the bundled CLI and say what happened; a refusal says what to do instead. */
  async refresh(server: FolderServer): Promise<void> {
    if (!await guard('Refreshing the steno skills')) return;
    const outcome = await refreshSkills(this.run, server.folder.uri.fsPath);
    if (!outcome.ok) {
      if (outcome.log) server.client.outputChannel?.appendLine(outcome.log);
      await vscode.window.showWarningMessage(this.named(server, refreshRefusal(outcome.error, 'vscode', this.bundled)));
      return;
    }
    await vscode.window.showInformationMessage(this.named(server, refreshedMessage(outcome.value)));
    await this.check(server);
  }

  dispose(): void { this.listening.dispose(); }
}

export interface UpdatesDeps {
  /** finds the agents' `steno`; the PATH check from @steno/host unless a test gives one */
  checkAgentSteno?: (bundled: string) => Promise<AgentSteno>;
  /** runs the bundled CLI; the CLI at `cli` unless a test gives one */
  run?: RunCli;
}

/**
 * Check the agents' `steno` once the workspace is trusted, and each folder's skills as its server reports it.
 * `cli` is the bundled CLI and `bundled` its version.
 */
export function registerUpdates(pool: ServerPool, cli: string, bundled: string, deps: UpdatesDeps = {}): vscode.Disposable[] {
  const find = deps.checkAgentSteno ?? (version => check({ env: editorEnv(), bundled: version }));
  return [
    whenTrusted(() => { void find(bundled).then(warnAgentSteno, () => {}); }),
    new SkillsNotices(pool, deps.run ?? bundledCli(cli), bundled),
  ];
}
