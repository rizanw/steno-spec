# Installation

Install the steno CLI, then the VS Code extension or the Paseo or Orca plugin if you work in one of those.

## The Steno CLI

Install the CLI from npm (Node ≥ 22). The package is `steno-spec` and the command is `steno`:

```bash
npm install -g steno-spec
```

To build from source instead, see [Contributing](../CONTRIBUTING.md).

## VS Code, Paseo and Orca (optional)

Each of these shows every spec with its lint findings and approvals, and carries its own copy of steno. Install the ones you use from their stores; the terminal command under each does the same.

### VS Code

The [extension](../packages/vscode/README.md) adds a sidebar with every spec, its lint findings and its approvals. Get it from the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=rzndwb.steno-vscode), or from [Open VSX](https://open-vsx.org/extension/rzndwb/steno-vscode) for Cursor, Windsurf, Trae and VSCodium:

```bash
code --install-extension rzndwb.steno-vscode
```

### Paseo

The [plugin](../packages/paseo/README.md) adds a steno panel to each [Paseo](https://paseo.sh) workspace with the same views and approvals. The agents it hands work to run the CLI above, so install both where the Paseo daemon runs. Get it from [Paseo's plugin page](https://paseo.sh/plugins/rizanw/steno), or:

```bash
paseo plugin install npm:steno-paseo
```

### Orca

The [plugin](../packages/orca/README.md) adds a steno panel to [Orca](https://github.com/stablyai/orca)'s right sidebar for the worktree you have focused, with the same views and approvals. The agents it starts run the CLI above from Orca's `PATH`, and each Orca command asks for your approval once. Get it from [Orca's plugin page](https://orca.dev/plugins/rizanw/steno-spec), or:

```bash
orca plugin catalog add rizanw/steno-spec
orca plugin install rizanw.steno
```

## Check it

```bash
steno --version
```

## Updating

- **The CLI.** Run the install command again: `npm install -g steno-spec`. About once a day `steno status`, `steno next` and `steno update` look up the newest published version in the background, and when a newer one is out they print a line saying so on standard error. See [the release check](cli.md#the-release-check) to turn it off.
- **The skills.** The skills `steno init` put in your project are copies of the CLI's. After you update the CLI, run `steno update` in each project to reinstall them; `status` and `next` remind you when they are behind. It refuses when you have edited a skill or when this steno is older than the one that installed them; see [`steno update`](cli.md#steno-update).
- **VS Code, Paseo and Orca.** Each store updates its plugin, and each plugin carries its own copy of steno, so updating the CLI does not change them.

## Next

[Set up your project](setup.md): add steno's skills for your agents and generate steering.
