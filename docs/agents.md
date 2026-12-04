# Agents

This page lists the coding agents steno installs its skills for, how to hand an agent a skill from an editor or a script, and how to add an agent.

## Supported agents

`steno init --agent` takes a comma list of these keys (default `claude,codex`):

| Key | Agent | Skills folder | Notes |
|---|---|---|---|
| `claude` | Claude Code | `.claude/skills/` | invoke as `/steno-spec` etc., or just describe what you want |
| `codex` | OpenAI Codex | `.agents/skills/` | reads the canonical copy directly, no link |
| `opencode` | OpenCode | `.agents/skills/` | reads the canonical copy directly, no link |
| `antigravity` | Google Antigravity | `.agents/skills/` | reads the canonical copy directly, no link |
| `cursor` | Cursor | `.cursor/skills/` | |
| `copilot` | GitHub Copilot | `.github/skills/` | |
| `gemini` | Gemini CLI | `.gemini/skills/` | |
| `kiro` | Kiro | `.kiro/skills/` | see [Coming from Kiro](kiro.md) |

The canonical skills always live in `.agents/skills/`, the path of the open Agent Skills spec. Every other agent gets a relative symlink per skill, or a copy with `--copy`. Claude Code and Codex get the most testing. The others install to the skills folder each one documents, and are tested less.

### Any other agent

`steno init` adds this block to `AGENTS.md`, which most agents read:

```md
## Spec-driven work (steno)
Specs live in `.steno/specs/<slug>/` (requirements.md, design.md, tasks.md). Use the `steno-*` skills in `.agents/skills/`.
Never read a whole spec: run `steno status`, `steno next`, `steno ctx <task>`, `steno show <id>`.
```

If your agent reads neither skills nor `AGENTS.md`, point it at `.agents/skills/steno-spec/SKILL.md`
when you start.

### Handing work to the agent

To start a skill from an editor or a script, name the skill and end with the spec. For one task, the
task comes first and the spec second, the order `steno ctx` takes them in. With Claude Code:

```text
/steno-run T3.1 my-spec          # task T3.1 of my-spec
/steno-run my-spec               # the next open task of my-spec
/steno-run                       # with one spec, or one not done: its next task
/steno-design my-spec            # write the design (also steno-brainstorm, steno-spec, steno-tasks)
/steno-review design my-spec     # review a stage: requirements, design, tasks or drift
/steno-steer                     # generate steering
```

The skill then passes the spec name to every `steno` command it runs. How a skill is invoked differs
by agent:

| Agent | Form |
|---|---|
| Claude Code, GitHub Copilot Chat | `/steno-run T3.1 my-spec` |
| OpenAI Codex | `$steno-run T3.1 my-spec` |
| Gemini CLI, OpenCode | `Use the steno-run skill with: T3.1 my-spec` |

### Adding an agent

One line in [`packages/core/src/agents.ts`](../packages/core/src/agents.ts): a key, a label, and the
folder the agent loads skills from. Set `native: true` if it already reads `.agents/skills/`.

The agents the VS Code extension can hand work to are a separate list, in
[`packages/vscode/src/agents.ts`](../packages/vscode/src/agents.ts): how to find the agent, and how to
pass it a call. The Paseo plugin needs no such list: it hands work to Paseo's own agents.
