# FAQ

Short answers to the questions people ask before they try steno. Each one links to the page with the details.

## Which coding agents does steno work with?

`steno init --agent` takes a key for each supported agent, among them Claude Code, OpenAI Codex, GitHub Copilot, Cursor, Gemini CLI, Kiro, Cline, Qoder, Trae, Amp and Junie. Give the key of every agent you use: steno links the skills where that agent looks and records it, so the VS Code extension and the Orca plugin can hand work to it. For any other agent, `steno init` adds a block to `AGENTS.md`, which most agents read. See [Agents](agents.md).

## Does steno call a model?

No. The CLI scaffolds, lints, traces and assembles context, and it never calls a model. The thinking is left to the agent you already use, working on your code the way it always has. The language server and the editor plugins make no network connections. The CLI makes one: about once a day it asks the npm registry whether a newer steno is out, sending no project data, and you can [turn that off](cli.md#the-release-check). See [Concepts](concepts.md#the-split-agent-writes-cli-checks).

## How much of the spec does the agent read for a task?

Only the task's packet. `steno ctx <task>` gathers the task, the acceptance criteria and design sections it references, the paths of the likely files and the matching steering, trimmed to 1500 tokens by default (`ctxBudget`). Anything trimmed is named in the packet, so the agent can fetch it with `steno show`. See [Context packets](concepts.md#context-packets).

## Do I have to approve every stage?

In a gated spec (`steno new`), yes. Requirements, design and tasks each need `steno approve`, and lint errors block it unless you pass `--force`. The agent never approves on its own. For small, well-understood changes, `steno quick` skips the gates. All three files are written at once and the spec goes straight to execute. See [Phases and gates](concepts.md#phases-and-gates).

## Do I need VS Code?

No. The CLI runs in any terminal and the skills run in your agent. The [VS Code extension](plugins.md#vs-code) and the [Paseo](plugins.md#paseo) and [Orca](plugins.md#orca) plugins are optional. Each one shows every spec with its lint findings and approvals. The extension is also on Open VSX, so it installs in Cursor, Windsurf, Trae and VSCodium.

## I already use Kiro. Can I keep my specs?

Yes. steno reads Kiro's spec files as they are, and its steering files use Kiro's frontmatter. It adds a `spec.yaml` beside them to track the phase. You can point steno at `.kiro/specs` and `.kiro/steering` so both tools work on the same files. See [Coming from Kiro](kiro.md).

## How is steno different from Kiro or Spec Kit?

Kiro runs in one IDE. steno uses the same file format and flow but works in any agent. Spec Kit also works across agents, but it puts the whole spec in the prompt. steno keeps its skills short and gives the agent one task's packet at a time. See [Token budget, by design](concepts.md#token-budget-by-design).
