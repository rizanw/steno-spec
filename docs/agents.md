# Agents

This page lists the coding agents steno installs its skills for, how to hand an agent a skill from an editor or a script, and how to add an agent.

## Supported agents

Every agent below can use steno. Name the ones you use to `steno init --agent`, a comma list of keys
(default `claude,codex`). `steno init` always writes the skills to `.agents/skills/`, and links them into
the skills folder of each agent that loads them from a folder of its own. An agent that reads
`.agents/skills/` itself gets no link.

`steno init` records the keys you give under `agents:` in `.steno/config.yaml`. The VS Code extension
and the Orca plugin hand work only to the agents recorded there (see [Plugins](plugins.md)), so give the key
of every agent you use, even one that needs no link. Running `steno init` again adds the keys you name to
the list. A config with no `agents:` list, such as one written by an older steno, lets them offer every agent
they can start.

| Agent | Key | Skills folder | Notes |
|---|---|---|---|
| Amp | `amp` | `.agents/skills/` | reads `.agents/skills/` itself, no link |
| Auggie | `auggie` | `.agents/skills/` | reads `.agents/skills/` itself, no link |
| BoldCreate | `boldcreate` | `.agents/skills/` | formerly Code Studio; reads `.agents/skills/` itself, no link; sub-agents not confirmed, which a review needs |
| Claude Code | `claude` | `.claude/skills/` | reviewers installed as sub-agents in `.claude/agents/`; invoke as `/steno-spec` etc., or just describe what you want |
| Cline | `cline` | `.cline/skills/` | a review needs sub-agents, which Cline may offer only in its CLI |
| CodeArts | `codearts` | `.codeartsdoer/skills/` | |
| CodeBuddy | `codebuddy` | `.codebuddy/skills/` | |
| Crush | `crush` | `.agents/skills/` | reads `.agents/skills/` itself, no link |
| Cursor | `cursor` | `.cursor/skills/` | |
| DeepSeek Harness | `dsh` | `.agents/skills/` | reads `.agents/skills/` itself, no link |
| Devin Desktop | `devin` | `.agents/skills/` | reads `.agents/skills/` itself, no link |
| Factory Droid | `droid` | `.agents/skills/` | reads `.agents/skills/` itself, no link |
| ForgeCode | `forgecode` | `.agents/skills/` | reads `.agents/skills/` itself, no link |
| Gemini CLI | `gemini` | `.gemini/skills/` | |
| GitHub Copilot | `copilot` | `.github/skills/` | |
| Google Antigravity | `antigravity` | `.agents/skills/` | reads `.agents/skills/` itself, no link |
| Grok Build | `grok` | `.grok/skills/` | |
| Hermes | `hermes` | `.agents/skills/` | reads `.agents/skills/` itself, no link |
| IBM Bob | `bob` | `.bob/skills/` | |
| Junie | `junie` | `.agents/skills/` | reads `.agents/skills/` itself, no link |
| Kilo Code | `kilo` | `.agents/skills/` | reads `.agents/skills/` itself, no link |
| Kiro | `kiro` | `.kiro/skills/` | see [Coming from Kiro](kiro.md) |
| MiniMax Code | `minimax` | `.agents/skills/` | reads `.agents/skills/` itself, no link |
| Mistral Vibe | `vibe` | `.agents/skills/` | reads `.agents/skills/` itself, no link |
| Muse Code | `muse` | `.agents/skills/` | reads `.agents/skills/` itself, no link |
| OpenAI Codex | `codex` | `.agents/skills/` | reads `.agents/skills/` itself, no link |
| OpenCode | `opencode` | `.agents/skills/` | reads `.agents/skills/` itself, no link |
| Pi | `pi` | `.agents/skills/` | reads `.agents/skills/` itself, no link; cannot start sub-agents, so a review stops here: run it from another agent |
| Qoder | `qoder` | `.qoder/skills/` | |
| Qwen Code | `qwen` | `.agents/skills/` | reads `.agents/skills/` itself, no link |
| Rovo Dev CLI | `rovo` | `.agents/skills/` | reads `.agents/skills/` itself, no link |
| Trae | `trae` | `.trae/skills/` | a review needs sub-agents, which Trae offers in SOLO Coder |
| Warp | `warp` | `.agents/skills/` | reads `.agents/skills/` itself, no link |
| ZCode | `zcode` | `.agents/skills/` | reads `.agents/skills/` itself, no link |
| Zoo Code | `zoo` | `.agents/skills/` | reads `.agents/skills/` itself, no link; sub-agents not confirmed, which a review needs |

The canonical skills always live in `.agents/skills/`, the path of the open Agent Skills spec. Every other agent gets a relative symlink per skill, or a copy with `--copy`.

Only Claude Code gets steno's reviewers as sub-agents of its own. In any other agent, `steno-review`
starts a plain sub-agent and hands it the reviewer's instructions, so a review in a fresh context needs
an agent that can start sub-agents. Where it cannot, the review stops and says so rather than review in
the conversation that wrote the spec. The Notes column marks the agents where that may happen; every
other agent in the table can start sub-agents.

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
pass it a call. Orca's is [`packages/orca/src/worker/agents.ts`](../packages/orca/src/worker/agents.ts),
the Orca id that starts each agent. An entry in either list carries the agent's key from `agents.ts` in
core: the pickers match it against the project's recorded `agents:`, so an entry without that key is
not offered in a project that records its agents. The Paseo plugin needs no such list: it hands work to Paseo's own agents.
