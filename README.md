<p align="center">
  <img src="./assets/steno.svg" alt="steno logo" width="140">
</p>

<h1 align="center">steno spec</h1>

<p align="center">
  <a href="https://www.npmjs.com/package/steno-spec"><img src="https://img.shields.io/npm/v/steno-spec" alt="npm version"></a>
  <a href="https://marketplace.visualstudio.com/items?itemName=rzndwb.steno-vscode"><img src="https://vsmarketplacebadges.dev/version-short/rzndwb.steno-vscode.svg?label=VS%20Code" alt="VS Code extension version"></a>
  <a href="https://paseo.sh/plugins/rizanw/steno"><img src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fplugins.paseo.sh%2Fplugins%2Frizanw%2Fsteno.json&query=%24.artifact.version&label=Paseo&prefix=v" alt="Paseo plugin version"></a>
  <a href="https://orca.dev/plugins/rizanw/steno-spec"><img src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Frizanw%2Fsteno-spec%2Fmain%2Forca-catalog.json&query=%24.plugins%5B0%5D.releases%5B0%5D.version&label=Orca&prefix=v" alt="Orca plugin version"></a>
  <a href="https://github.com/rizanw/steno-spec/actions/workflows/ci.yml"><img src="https://github.com/rizanw/steno-spec/actions/workflows/ci.yml/badge.svg" alt="CI status"></a>
  <a href="LICENSE"><img src="https://img.shields.io/npm/l/steno-spec" alt="MIT license"></a>
</p>

<p align="center">
  <strong>Shorthand specs for any coding agent.</strong><br>
  Plan a feature before you build it: requirements, then design, then tasks, then code. steno checks
  each stage and waits for your approval before the next one starts. It works with Claude Code, Codex,
  Antigravity, Cursor, Copilot, Gemini CLI, OpenCode and Kiro, and it keeps the token bill small.
</p>

<p align="center">
  <a href="https://steno.rzndwb.xyz/"><strong>Website</strong></a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="examples/link-shortener/TUTORIAL.md">Tutorial</a> ·
  <a href="docs/quickstart.md">Quickstart</a> ·
  <a href="docs/concepts.md">Concepts</a> ·
  <a href="docs/cli.md">CLI reference</a> ·
  <a href="docs/agents.md">Agents</a> ·
  <a href="packages/vscode/README.md">VS Code extension</a> ·
  <a href="packages/paseo/README.md">Paseo plugin</a> ·
  <a href="packages/orca/README.md">Orca plugin</a>
</p>

---

Your agent does the writing and steno does the checking. The `steno` command has no model in it. It
creates the spec files, lints them, traces every task back to a requirement, and hands your agent only
what the current task needs. The thinking stays with the agent you already use.

- **Specs are plain Markdown.** `requirements.md`, `design.md` and `tasks.md`, with EARS criteria and
  stable IDs, so any agent can read and write them.
- **A task gets a packet, not the whole spec.** `steno ctx T1.1` gives the agent the criteria, terms,
  design sections and files for that one task. That is usually a few hundred tokens.
- **Reviews start fresh.** `steno-review` runs read-only reviewers that see the document and nothing
  of your conversation.
- **You can follow along in your editor.** The [plugins](#plugins) show where each spec stands, list
  the lint findings and give you the approvals.

## See it in action

You talk to your agent, and the `steno-*` skills run the CLI for you:

```text
you   > start a spec for link expiry: a link can be given an expiry time, after which
        it no longer redirects

agent > steno new link-expiry              → explores the code, outlines 5 requirements,
        steno lint requirements            → writes EARS criteria, fixes lint, asks you to approve

you   > approved. write the design

agent > steno approve requirements         → design.md, every section traced to criteria

you   > approved. break it into tasks

agent > steno approve design               → tasks.md with _Requirements:_ / _Design:_ footers

you   > do the next task

agent > steno next                         → T2.1 Accept expiresAt in LinkService.create
        steno ctx T2.1                     → reads one packet, implements, runs tests
        steno done T2.1                    → next: T2.2
```

Here is the same CLI run by hand on the finished spec in [examples/link-shortener](./examples/link-shortener):

![steno status, show and ctx running on the link-shortener example](./assets/demo.gif)

The packet is what keeps it cheap. For `T2.1`, this is all the agent reads. It's shortened here, so run `steno ctx T2.1` in the example to see the whole packet:

```md
# T2.1 Accept `expiresAt` in `LinkService.create`, store it only when given
(part of T2 Service rules)

## Requirements
R1.1 WHEN a Link_Creator creates a Link with an Expiry_Time later than the current time, THE Shortener SHALL create the Link with that Expiry_Time.
R1.2 WHEN a Link_Creator creates a Link without an Expiry_Time, THE Shortener SHALL create a Link that never expires.

## Terms
Expiry_Time: the moment, chosen by the Link_Creator at creation, from which a Link no longer redirects.

## Design
### Create with expiry {#D-create}
_Satisfies: 1.1, 1.2, 3.1_
- Files: `src/links.ts`, `src/server.ts`
- `LinkService.create` calls `parseExpiry(input.expiresAt, clock())` and stores the result on the link (1.1).

## Likely files
src/links.ts
test/links.test.ts

## When finished
steno done T2.1
```

That spec is real. You can read it, and the code it produced, in [examples/link-shortener](examples/link-shortener).

## Quick start

You need Node 22 or later, on macOS, Linux or Windows. The npm package is called `steno-spec`, and the
command it installs is `steno`:

```bash
npm install -g steno-spec
```

Then set up your project, naming the agents you use:

```bash
steno init --agent claude,codex,opencode
```

Want to look around first? `npx steno-spec init --agent claude` sets up a project without installing
anything. Install the CLI before you hand work to your agent, though, because the skills call `steno`
directly.

Each supported agent has a key, such as `claude`, `codex`, `copilot`, `cursor`, `gemini` or `kiro`.
`steno init --list-agents` prints them all ([details](docs/agents.md)). Then open your agent and ask:

```text
> generate steering                       # once per project
> start a spec for <the feature you want>
```

The [tutorial](examples/link-shortener/TUTORIAL.md) builds a feature on the example project in about
half an hour. [Quickstart](docs/quickstart.md) walks through every step, including quick
mode, bugfix specs and brainstorming.

## The workflow

```mermaid
flowchart LR
  brief(["brief<br/>(optional)"]) -- "approve" --> req["requirements"]
  req -- "lint · review? → revise" --> req
  req -- "approve" --> design["design"]
  design -- "lint · review? → revise" --> design
  design -- "approve" --> tasks["tasks"]
  tasks -- "lint · review? → revise" --> tasks
  tasks -- "approve" --> exec["execute"]
  exec -- "next task" --> exec
  exec -- "all tasks done" --> done(["done"])
  done -- "drift review?" --> done
```
<!-- npm-text
```text
brief?  →  requirements  →  design     →  tasks      →  execute      →  done
approve    ↺ lint           ↺ lint        ↺ lint        ↺ next task     drift review?
           ↺ review?        ↺ review?     ↺ review?
           approve →        approve →     approve →

↺ sends you back to revise the same stage. Only approve moves to the next one.
```
-->

Every stage has a skill that writes it and a gate that ends it. When lint or a review finds a problem,
the document goes back for another pass. Reviews are optional, whenever you want one. Nothing moves to
the next stage until you approve it.

| Phase | Say to your agent | Skill | CLI underneath |
|---|---|---|---|
| Steering *(once per project)* | "generate steering" | `steno-steer` | `steno steer scan`, `steno steer new --all`, `steno steer lint` |
| 0. Brief *(optional)* | "brainstorm this idea first" | `steno-brainstorm` | `steno new --brief`, or EGM's `egm-brainstorm` if you ask for it |
| 1. Requirements | "start a spec for …" | `steno-spec` | `steno new`, `steno lint requirements` |
| 2. Design | "write the design" | `steno-design` | `steno approve requirements`, `steno lint design` |
| 3. Tasks | "break it into tasks" | `steno-tasks` | `steno approve design`, `steno lint tasks`, `steno trace` |
| 4. Execute | "do the next task" | `steno-run` | `steno next`, `steno ctx`, `steno done` |
| Review *(any time)* | "review the design" | `steno-review` | `steno review --stage …`, or EGM's `egm-review` with `reviewer: egm` |

Running `steno new` yourself only gives you an empty template. Ask your agent instead: it explores the
code, outlines the requirements, writes the criteria, fixes the lint and hands the result back to you.

`steno lint` catches what a careful reviewer would: a missing SHALL, vague words, undefined terms,
implementation detail in requirements, and requirements that no design section or task covers.

## Plugins

Your agent writes the spec. A plugin lets you see where every spec stands, read the lint findings and
approve each stage without leaving your editor.

| Plugin | Install |
|---|---|
| [VS Code](packages/vscode/README.md) | `code --install-extension rzndwb.steno-vscode` |
| [Paseo](packages/paseo/README.md) | `paseo plugin install npm:steno-paseo` |
| [Orca](packages/orca/README.md) | `orca plugin catalog add rizanw/steno-spec`, then `orca plugin install rizanw.steno` |

All three plugins let you approve a phase, tick a task off or reopen it, and hand
writing, reviewing or a task to an agent. When you hand work over, the agent gets a short skill call
such as `/steno-run T2.1 link-expiry` and never the contents of your files. The VS Code extension is on
Open VSX too, so it also installs in Cursor, Windsurf and VSCodium.

None of the plugins has a model or talks to the network, and each one brings its own copy of steno.
In Paseo and Orca, your agents run the `steno` on their own `PATH`, so install the CLI there as well.

## Build on steno

Building another editor integration or a script? You don't have to parse the Markdown yourself.

- **`steno lsp`** is a language server over stdio. It gives you diagnostics, document symbols and task
  lenses, plus requests for the spec tree, a task packet, approvals and task state.
- **`--json`** on the commands a client needs returns the same shapes as the server.

Both follow one versioned [JSON contract](docs/json-contract.md). Within a protocol version it only
grows, so what you build today keeps working.

## Docs

- [Tutorial](examples/link-shortener/TUTORIAL.md): build a feature on the example project
- [Installation](docs/installation.md): the CLI, and the VS Code, Paseo and Orca plugins
- [Set up your project](docs/setup.md): `steno init` and steering
- [Quickstart](docs/quickstart.md): a first spec from start to finish, quick mode, bugfixes
- [Concepts](docs/concepts.md): phases and gates, IDs, EARS, lint rules, context packets, steering
- [CLI reference](docs/cli.md): every command and flag
- [Agents](docs/agents.md): supported agents, handing a skill to one, adding an agent
- [Extensions & plugins](docs/plugins.md): VS Code, Paseo and Orca, and building another integration
- [EGM reviews](docs/egm.md): reviewing and brainstorming through EGM
- [Coming from Kiro](docs/kiro.md): sharing Kiro's spec folders or importing a copy
- [VS Code extension](packages/vscode/README.md): the sidebar, approvals, handing work to your agent
- [Paseo plugin](packages/paseo/README.md): the steno panel in Paseo, approvals, handing work to an agent
- [Orca plugin](packages/orca/README.md): the steno panel in Orca, approvals, handing work to an agent
- [JSON contract](docs/json-contract.md): every shape `steno lsp` and `--json` return
- [FAQ](docs/faq.md): short answers on agents, models, token use, approvals and coming from Kiro
- [Contributing](CONTRIBUTING.md): building from source, tests, commit messages, design principles

## License

[MIT](LICENSE)
