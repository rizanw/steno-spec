# Set up your project

Do this once in each project you want to spec: `steno init` adds steno's skills for your agents, and your agent writes the steering files every spec starts from.

## Initialise

In the root of the project you want to spec:

```bash
steno init --agent claude,codex,opencode
```

```text
initialised ./.steno
skills (7): steno-brainstorm, steno-design, steno-review, steno-run, steno-spec, steno-steer, steno-tasks
  claude      .claude/skills
  codex       .agents/skills
  opencode    .agents/skills
reviewers (6) for claude: .claude/agents/steno-reviewer-*.md
next: ask your agent to "generate steering" (steno-steer), then: steno new <feature-slug>
```

What you get:

```text
.steno/
  config.yaml        specsDir, steeringDir, ctxBudget, steeringBudget, reviewer, agents
  specs/             one folder per spec
  steering/          optional project context (see Concepts)
.agents/skills/      the seven steno-* skills (canonical copy)
.claude/skills/      symlinks to .agents/skills (one folder per non-native agent)
.claude/agents/      steno's reviewers as read-only sub-agents (Claude Code only)
AGENTS.md            a short block telling any agent how to read specs cheaply
```

Use `--copy` instead of symlinks if your tooling or OS does not follow them, and `--no-agents-md` to leave `AGENTS.md` alone. Re-running `init` keeps your config and adds any agents you name. It won't overwrite a skill you edited unless you add `--force`. After you upgrade the CLI, run [`steno update`](cli.md#steno-update) to bring the skills up to date.

Commit `.steno/`, `.agents/` and the agent skill folders so your team gets the same skills.

## Generate steering (once per project)

```text
> generate steering
```

The `steno-steer` skill runs `steno steer scan`, which fingerprints the repo at zero tokens and suggests files: `product.md`, `tech.md`, `structure.md`, and topic files the repo shows evidence for, such as `database.md` when it finds an ORM or a migrations folder. The agent fills each file with facts from the few files the scan names, then runs `steno steer lint`. From then on every spec and task packet starts from those facts. You can skip this on a toy project. `steno new` will remind you.

## Next

[Quickstart](quickstart.md): walk one feature from idea to finished tasks.
