# Installation

Install the steno CLI, then the VS Code extension or the Paseo or Orca plugin if you work in one of those.

## The Steno CLI

Install the CLI from npm. It needs Node 22 or later. The package is `steno-spec` and the command is `steno`:

```bash
npm install -g steno-spec
```

To build from source instead, see [Contributing](../CONTRIBUTING.md).

## VS Code, Paseo and Orca (optional)

Each of these shows every spec with its lint findings and approvals, and carries its own copy of steno. Install the ones you use from their stores, or with the terminal command under each.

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

- **The CLI.** Run `npm install -g steno-spec` again. steno checks for a new version about once a day and tells you when one is out. You can [turn that off](cli.md#the-release-check).
- **The skills.** Your project has its own copy of the skills. After you update the CLI, run [`steno update`](cli.md#steno-update) in each project, and `steno status` will remind you if you forget. It won't overwrite a skill you edited, or skills from a newer steno, unless you add `--force`. In a project set up with steno 0.2.0 or earlier, it can't tell your edits apart yet, so it copies them to `.steno/skills-backup/` before updating.
- **VS Code, Paseo and Orca.** Each one updates from its own store and carries its own copy of steno, so updating the CLI doesn't change them.

## Next

[Set up your project](setup.md): add steno's skills for your agents and generate steering.
