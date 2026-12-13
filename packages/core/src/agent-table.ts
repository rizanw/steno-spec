// Data only, so the host rules can name the agents `steno init --agent` accepts without pulling in file access.
/**
 * Where each coding agent discovers skills. The canonical copy always lives in
 * `.agents/skills/` (the path the open Agent Skills spec and Codex use); other
 * agents get a symlink. `native: true` means the agent already reads `.agents/skills`.
 */
export interface AgentTarget {
  key: string; label: string; skillsDir: string; native?: boolean; note?: string;
  /** Folder the agent loads named sub-agent definitions from, when its format is known. Reviewers are installed there. */
  subagentsDir?: string;
}

export const AGENTS: AgentTarget[] = [
  { key: 'codex', label: 'OpenAI Codex', skillsDir: '.agents/skills', native: true },
  { key: 'opencode', label: 'OpenCode', skillsDir: '.agents/skills', native: true },
  { key: 'antigravity', label: 'Google Antigravity', skillsDir: '.agents/skills', native: true },
  { key: 'claude', label: 'Claude Code', skillsDir: '.claude/skills', subagentsDir: '.claude/agents' },
  { key: 'cursor', label: 'Cursor', skillsDir: '.cursor/skills' },
  { key: 'copilot', label: 'GitHub Copilot', skillsDir: '.github/skills' },
  { key: 'gemini', label: 'Gemini CLI', skillsDir: '.gemini/skills' },
  { key: 'kiro', label: 'Kiro', skillsDir: '.kiro/skills', note: 'set specsDir: .kiro/specs in .steno/config.yaml to share specs with Kiro' },
  { key: 'bob', label: 'IBM Bob', skillsDir: '.bob/skills' },
  { key: 'cline', label: 'Cline', skillsDir: '.cline/skills' },
  { key: 'codearts', label: 'CodeArts', skillsDir: '.codeartsdoer/skills' },
  { key: 'codebuddy', label: 'CodeBuddy', skillsDir: '.codebuddy/skills' },
  { key: 'grok', label: 'Grok Build', skillsDir: '.grok/skills' },
  { key: 'qoder', label: 'Qoder', skillsDir: '.qoder/skills' },
  { key: 'trae', label: 'Trae', skillsDir: '.trae/skills' },
  { key: 'amp', label: 'Amp', skillsDir: '.agents/skills', native: true },
  { key: 'auggie', label: 'Auggie', skillsDir: '.agents/skills', native: true },
  { key: 'boldcreate', label: 'BoldCreate', skillsDir: '.agents/skills', native: true },
  { key: 'crush', label: 'Crush', skillsDir: '.agents/skills', native: true },
  { key: 'dsh', label: 'DeepSeek Harness', skillsDir: '.agents/skills', native: true },
  { key: 'devin', label: 'Devin Desktop', skillsDir: '.agents/skills', native: true },
  { key: 'droid', label: 'Factory Droid', skillsDir: '.agents/skills', native: true },
  { key: 'forgecode', label: 'ForgeCode', skillsDir: '.agents/skills', native: true },
  { key: 'hermes', label: 'Hermes', skillsDir: '.agents/skills', native: true },
  { key: 'junie', label: 'Junie', skillsDir: '.agents/skills', native: true },
  { key: 'kilo', label: 'Kilo Code', skillsDir: '.agents/skills', native: true },
  { key: 'minimax', label: 'MiniMax Code', skillsDir: '.agents/skills', native: true },
  { key: 'vibe', label: 'Mistral Vibe', skillsDir: '.agents/skills', native: true },
  { key: 'muse', label: 'Muse Code', skillsDir: '.agents/skills', native: true },
  { key: 'pi', label: 'Pi', skillsDir: '.agents/skills', native: true },
  { key: 'qwen', label: 'Qwen Code', skillsDir: '.agents/skills', native: true },
  { key: 'rovo', label: 'Rovo Dev CLI', skillsDir: '.agents/skills', native: true },
  { key: 'warp', label: 'Warp', skillsDir: '.agents/skills', native: true },
  { key: 'zcode', label: 'ZCode', skillsDir: '.agents/skills', native: true },
  { key: 'zoo', label: 'Zoo Code', skillsDir: '.agents/skills', native: true },
];
