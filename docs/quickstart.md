# Quickstart

This walks one feature from idea to finished tasks. It takes about as long as the feature itself:
steno adds gates and checks, not ceremony. It assumes steno is [installed](installation.md) and your project is [set up](setup.md).

## 1. Ask for a spec

Open your agent in the project and describe the feature in a sentence or two:

```text
> start a spec for password reset: a user who forgets their password gets an emailed link that lets them set a new one
```

The `steno-spec` skill takes it from there:

1. **Intake.** Asks whether it is a feature or a bugfix and which mode you want (gated, quick, or brief first), then runs `steno new <slug>`.
2. **Explore.** Reads `.steno/steering/` and the code the feature touches, using a sub-agent when the harness has one.
3. **Outline.** Writes the Introduction, a Glossary of `Term_Names`, and one `### Requirement N:` per capability with its user story, then checks the outline with you.
4. **Detail.** Adds 3–6 EARS acceptance criteria per requirement, in user terms only.
5. **Check.** Runs `steno lint requirements` and fixes what it can.
6. **Hand over.** Shows you the result and offers: approve, fresh-context review, or edit.

You can check where things stand at any time:

```bash
steno status
```

```text
password-reset — Password reset  [feature, gated]
phase: requirements   approved: none
R 1 (3 criteria)   D 0 sections   T 0/0 done
lint: 0 errors, 1 warnings
changed since last status: requirements.md
next: run the steno-spec skill (tell your agent: "write the requirements for <slug>"); it scaffolds and fills requirements.md, then: steno lint && steno approve requirements
```

In VS Code the same facts are in the steno sidebar: each spec with its phase or the tasks left, and each lint finding on its line. In Paseo they are in the steno tab of the workspace's Explorer, and in Orca in the steno panel of the right sidebar.

## 2. Approve, design, approve, plan

Each phase ends at a gate you control. Say "approved" (or run the command yourself, or click **Approve** on the document in VS Code, Paseo or Orca) and the agent moves on:

| You say | What happens |
|---|---|
| "approved, write the design" | `steno approve requirements` records the gate; `steno-design` runs `steno scaffold` for the `design.md` skeleton and fills it so every requirement is satisfied by a named `{#D-id}` section |
| "approved, break it into tasks" | `steno approve design` records the gate; `steno-tasks` scaffolds `tasks.md` and fills it with numbered checkboxes and `_Requirements:_` / `_Design:_` footers |
| "approved" | `steno approve tasks` moves the spec to the execute phase |

`approve` refuses while `steno lint` reports errors. Warnings do not block. `--force` overrides errors when you have a reason.

To see that everything is connected before you start building:

```bash
steno trace
```

```text
R1    Reset a password by email      crit 3  design D-reset-flow  tasks T1.1,T1.2 (0/2 done)
```

## 3. Build, one task at a time

```text
> do the next task
```

`steno-run` loops over:

```bash
steno next          # [ ]  T1.1 Add the reset request endpoint
steno ctx T1.1      # the packet: criteria, terms, design section, likely files
# … implement and test …
steno done T1.1     # ticks the box, completes parents, prints the next task
```

The agent works from the packet, not from the spec files. If the packet trims something to fit the budget, it says what (for example `trimmed: D-arch`) and the agent can fetch it with `steno show D-arch`.

Say "continue the spec" to keep going, or stop after any task. When the last task is done the spec moves to `done`.

## 4. Review (optional, any phase)

```text
> review the design
```

`steno-review` runs `steno review --stage design`, which writes a packet to `.steno/specs/<slug>/reviews/` containing only the document, the requirements outline, the trace, and the source files the design references. A reviewer with no conversation history reads that and nothing else. steno starts its own read-only reviewer personas. With `reviewer: egm` and [EGM](egm.md) installed, the review runs through `egm-review` instead. If the harness cannot spawn a sub-agent, the skill stops and says so rather than reviewing with a polluted context.

After shipping, `steno review --stage drift` builds a packet for checking the code against the spec.

## Other ways to start

**Quick spec** for small, well-understood work. All three files at once, no gates:

```text
> quick spec for fixing the date picker crash
```

```bash
steno quick fix-date-picker
```

**Bugfix spec.** `bugfix.md` replaces `requirements.md`, with Current, Expected and Unchanged Behavior sections so the fix does not break what works today:

```text
> bugfix spec for search returning duplicate results
```

```bash
steno new duplicate-search-results --bugfix
```

**Brief first.** For an idea that is not scoped yet. `steno-brainstorm` stress-tests it (through EGM's `egm-brainstorm` if you ask for it) and saves the agreed direction as `brief.md`:

```text
> brainstorm team workspaces before we write requirements
```

```bash
steno new team-workspaces --brief
```

## Next

- [Tutorial](../examples/link-shortener/TUTORIAL.md): build a feature on the example project, with a finished spec to compare against
- [Concepts](concepts.md): what the IDs, lint rules and packets are doing
- [CLI reference](cli.md): every command and flag
- [Agents](agents.md): every supported agent, and handing a skill to one
- [Extensions & plugins](plugins.md): VS Code, Paseo and Orca
- [EGM reviews](egm.md): reviewing and brainstorming through EGM
- [Coming from Kiro](kiro.md): using steno on Kiro's specs
- [VS Code extension](../packages/vscode/README.md): the sidebar, approvals, handing work to your agent
- [Paseo plugin](../packages/paseo/README.md): the steno panel in Paseo, approvals, handing work to an agent
- [Orca plugin](../packages/orca/README.md): the steno panel in Orca, approvals, handing work to an agent
- [JSON contract](json-contract.md): what `steno lsp` and `--json` return, for building on steno
