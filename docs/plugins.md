# Extensions & plugins

steno works from the terminal alone. The VS Code extension and the Paseo and Orca plugins are optional: each shows every spec with its lint findings and approvals, and hands work to your agent.

## VS Code

The [VS Code extension](../packages/vscode/README.md) shows every spec and steering file in a sidebar,
puts lint findings on their lines, and lets you approve a phase or tick a task from the tree. It has no
model in it. To write, review or run something, it sends one of the [skill calls](agents.md#handing-work-to-the-agent) to the agent you pick:
Copilot Chat or Claude Code through their extensions, Claude Code, Codex CLI, Gemini CLI or OpenCode in
a new terminal, or the clipboard for anything else.

The picker lists the agents you set up with `steno init --agent` (the `agents:` list in `.steno/config.yaml`) that are installed in this editor or on `PATH`, then the clipboard. If none of them is installed, it offers only the clipboard and suggests `steno init --agent` keys for agents it found on this machine. If the config has no `agents:` list, as in a project set up by an older steno, or the project hasn't loaded yet, it lists every agent found.

The extension remembers your pick per project folder, so each folder of a multi-root workspace keeps its own. A folder you haven't picked for uses the agent an older version saved for the whole workspace. Your pick is dropped, and the next hand-off asks again, when:

- the agent is removed from the config, or is no longer installed
- you picked the clipboard because no agent was available (or an older version saved it), and now one is

If you pick the clipboard while agents are listed, it stays.

The status bar shows the agent of the folder your active editor is in. With several project folders and no editor open in one, it reads **choose agent**, and clicking it asks which folder first.

When a folder's skills are out of date, VS Code shows a warning with a **Refresh skills** button. It also warns
when the `steno` your agents run is missing or does not match the one the extension carries (see
[Skills and the agents' steno](#skills-and-the-agents-steno)).

Install it from the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=rzndwb.steno-vscode), or from
[Open VSX](https://open-vsx.org/extension/rzndwb/steno-vscode) in Cursor, Windsurf, Trae and VSCodium.

## Paseo

The [Paseo plugin](../packages/paseo/README.md) adds a **steno** tab to each workspace's Explorer in
[Paseo](https://paseo.sh). It shows the workspace's specs and steering, lists each document's lint
problems, and lets you approve a phase or tick a task. It has no model in it. To write, review or run
something, it puts one of the [skill calls](agents.md#handing-work-to-the-agent), unsent, in the composer of the agent you have open, else in
an open New Agent screen, else in the most recent agent, or copies it to the clipboard when there is no
agent. You read the call and send it.

The `agents:` list in `.steno/config.yaml` does not change what Paseo offers: it never starts an agent, it hands the call to agents already running in the workspace.

The plugin carries its own CLI and language server, so the panel works on its own. The agents it hands work to run `steno` from the Paseo daemon's `PATH`, so install the CLI where the daemon runs. Get the plugin from [Paseo's plugin page](https://paseo.sh/plugins/rizanw/steno), or from a terminal:

```bash
paseo plugin install npm:steno-paseo
npm install -g steno-spec
```

If that `steno` is missing, older than the copy the plugin carries, or speaks another protocol, the panel shows a warning bar with the command that installs the plugin's version. **Set Up steno** in the panel runs `steno init` for a folder, with the agents you pick. When the workspace's skills are out of date, the panel says so, with a **Refresh Skills** button.

## Orca

The [Orca plugin](../packages/orca/README.md) adds a **steno** panel to [Orca](https://github.com/stablyai/orca)'s right
sidebar, for the worktree you have focused. It shows the same specs, steering and lint problems, and the
same approvals. To write, review or run something, it starts the agent you pick in that worktree and types
one of the [skill calls](agents.md#handing-work-to-the-agent) into its terminal without sending it. When it cannot, it copies the call to the clipboard.

Orca offers only the agents you set up with `steno init --agent` that it can start, for hand-offs, **New Spec** and the panel's Agent line. If you remove an agent from the config, the next hand-off asks again. If none of your agents can run in Orca, the panel tells you which `steno init --agent` keys to add. You can still open **New Spec** and write the first document yourself. A project set up by an older steno, with no `agents:` list, offers every agent Orca can start.

The plugin carries its own CLI and language server. The agents it starts run `steno` from Orca's `PATH`, so install the CLI too. Get the plugin from [Orca's plugin page](https://orca.dev/plugins/rizanw/steno-spec), or from a terminal:

```bash
orca plugin catalog add rizanw/steno-spec
orca plugin install rizanw.steno
npm install -g steno-spec
```

As in Paseo, a warning bar tells you when the agents' `steno` is missing or does not match, with a **Re-check** button, and when the worktree's skills are out of date, with a **Refresh skills** button.

## Skills and the agents' steno

Each plugin carries its own copy of steno and checks two things against it:

- **The project's skills.** When they are older than the plugin's, refreshing runs `steno update` with the plugin's copy. A skill you edited is never overwritten: the plugin names it and gives the `--force` command to run yourself. When the skills come from a newer steno, or `.steno/config.yaml` names an agent the plugin doesn't know, the fix is to update the plugin. Paseo and Orca check again when the skills change on disk, for example after you run `steno update` in a terminal.
- **The `steno` your agents run.** The agents call `steno` from `PATH`, not the plugin's copy. If it is missing, older, or speaks another protocol, the warning gives the `npm install -g steno-spec@<version>` command that matches the plugin.

The plugins don't check npm for a newer steno. They update through their own store, and the [release check](cli.md#the-release-check) is off for the copy of steno they run.

## Building another integration

The VS Code extension and the Paseo and Orca plugins use nothing private. `steno lsp` is a language server any editor can start, and every command takes `--json`. Both return the shapes in the [JSON contract](json-contract.md). See [`steno lsp`](cli.md#steno-lsp) for what the server offers.
