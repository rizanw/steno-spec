# Extensions & plugins

steno works from the terminal alone. The VS Code extension and the Paseo and Orca plugins are optional: each shows every spec with its lint findings and approvals, and hands work to your agent.

## VS Code

The [VS Code extension](../packages/vscode/README.md) shows every spec and steering file in a sidebar,
puts lint findings on their lines, and lets you approve a phase or tick a task from the tree. It has no
model in it. To write, review or run something, it sends one of the [skill calls](agents.md#handing-work-to-the-agent) to the agent you pick:
Copilot Chat or Claude Code through their extensions, Claude Code, Codex CLI, Gemini CLI or OpenCode in
a new terminal, or the clipboard for anything else.

Install it from the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=rzndwb.steno-vscode), or from
[Open VSX](https://open-vsx.org/extension/rzndwb/steno-vscode) in Cursor, Windsurf, Trae and VSCodium.

## Paseo

The [Paseo plugin](../packages/paseo/README.md) adds a **steno** tab to each workspace's Explorer in
[Paseo](https://paseo.sh). It shows the workspace's specs and steering, lists each document's lint
problems, and lets you approve a phase or tick a task. It has no model in it. To write, review or run
something, it puts one of the [skill calls](agents.md#handing-work-to-the-agent), unsent, in the composer of the agent you have open, else in
an open New Agent screen, else in the most recent agent, or copies it to the clipboard when there is no
agent. You read the call and send it.

The plugin carries its own CLI and language server, so the panel works on its own. The agents it hands
work to run `steno` from the Paseo daemon's `PATH`, so install the CLI where the daemon runs. Get the plugin
from [Paseo's plugin page](https://paseo.sh/plugins/rizanw/steno), or from a terminal:

```bash
paseo plugin install npm:steno-paseo
npm install -g steno-spec
```

If that `steno` is missing, older than the copy the plugin carries, or speaks another protocol, the panel
shows a warning bar with the command that installs the plugin's version. **Set Up steno** in the panel runs `steno init` for a folder, with the agents you pick.

## Orca

The [Orca plugin](../packages/orca/README.md) adds a **steno** panel to [Orca](https://github.com/stablyai/orca)'s right
sidebar, for the worktree you have focused. It shows the same specs, steering and lint problems, and the
same approvals. To write, review or run something, it starts the agent you pick in that worktree and types
one of the [skill calls](agents.md#handing-work-to-the-agent) into its terminal without sending it. When it cannot, it copies the call to the clipboard.

The plugin carries its own CLI and language server. The agents it starts run `steno` from Orca's `PATH`, so
install the CLI too. Get the plugin from [Orca's plugin page](https://orca.dev/plugins/rizanw/steno-spec), or from a terminal:

```bash
orca plugin catalog add rizanw/steno-spec
orca plugin install rizanw.steno
npm install -g steno-spec
```

## Building another integration

The VS Code extension and the Paseo and Orca plugins use nothing private. `steno lsp` is a language server any editor can start, and every
command takes `--json`. Both return the shapes in the [JSON contract](json-contract.md). See
[`steno lsp`](cli.md#steno-lsp) for what the server offers.
