# EGM reviews

[EGM](https://github.com/google/elephant-goldfish-model) ([egm.dev](https://egm.dev)) splits spec
work between an **elephant**, the agent with full project context that drafts, and a **goldfish**,
a reviewer with no history that sees only the document and the sources it cites, so it catches the
assumptions the elephant stopped noticing. EGM covers brainstorm, drafting, review and drift for
design docs. steno adds the requirements, tasks and execution phases and the ID traceability EGM
does not have.

steno does not need EGM. By default (`reviewer: default`) `steno-review` uses steno's own reviewers, and `steno-brainstorm` runs its own lightweight version. EGM is an integration you switch on when you want critique from EGM.

With `reviewer: egm` in `.steno/config.yaml`, reviews go to EGM when it is installed. You can also ask for EGM in a single request ("review the design with EGM", "brainstorm this with EGM") without changing the setting:

| steno skill | Hands off to | Result saved as |
|---|---|---|
| `steno-brainstorm` | `egm-brainstorm` | `brief.md` (Problem, Proposed direction, Alternatives considered, Open questions, Decision) |
| `steno-review` | `egm-review` | `reviews/<date>-<stage>.md` |
| `steno-review` (drift) | `egm-drift-report` | `reviews/<date>-drift.md` |

Install EGM in Claude Code:

```bash
claude plugin marketplace add google/elephant-goldfish-model 

claude plugin install egm@egm
```

Or in Codex:

```bash
codex plugin marketplace add google/elephant-goldfish-model

codex plugin add egm@egm
```

With `reviewer: default`, `steno-review` starts its own zero-history reviewers using the personas in `.agents/skills/steno-review/reviewers/`: scope, completeness, clarity, code-fit, implementability, and EARS. The scope reviewer only proposes what to cut, defer, merge or split. Every finding is a `fix` (rewrite or delete existing text), a `decide` (a question for you, with options) or a `note` for the next stage. The skill asks you the `decide` findings first and never adds to the spec without your yes. When you choose a split, the skill creates the new spec with `steno new` and moves the requirements into it before it removes them from the original. Either way the reviewer reads only the packet from `steno review`. If the harness cannot spawn a sub-agent, the skill stops and tells you, instead of reviewing inside the same context that wrote the document.

For Claude Code, `steno init` also writes each persona as a registered read-only sub-agent in `.claude/agents/steno-reviewer-<persona>.md` (tools: Read, Grep, Glob). The skill uses these when they exist, because a registered reviewer starts with far less context than a general-purpose sub-agent handed the same persona file. Restart Claude Code after `steno init` so it loads them. Other agents fall back to a plain sub-agent.

## Which to use

A pilot benchmark on one requirements document ([bench/review-pilot](../bench/review-pilot/README.md)) found that steno's reviewers and EGM's each caught all ten planted defects. It was run before the scope reviewer was added. steno's used under half the tokens and returned far fewer findings on a document with nothing planted. EGM's design reviewer raised deeper risks that steno's did not. The benchmark did not cover the design stage, where EGM is aimed.
