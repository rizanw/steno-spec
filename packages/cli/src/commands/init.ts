import { Command } from 'commander';
import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { AGENTS, agentByKey, readConfig, saveConfig, configTemplate, REVIEWER_AGENT_PREFIX, installSkills, loadUpdateInputs, planUpdate, backupSkills } from '@steno/core';
import { ctxFromOpts, out, fail } from '../io.js';
import { refusalError } from '../updates.js';

declare const __STENO_VERSION__: string;
const version = __STENO_VERSION__;
const require = createRequire(import.meta.url);
/** Skills ship inside the published package (`<pkg>/skills`); in the workspace they come from @steno/skills. */
export function skillsSource(): string {
  const bundled = join(dirname(fileURLToPath(import.meta.url)), '..', 'skills');
  if (existsSync(join(bundled, 'steno-spec', 'SKILL.md'))) return bundled;
  return join(dirname(require.resolve('@steno/skills/package.json')), 'skills');
}

const AGENTS_MD_BLOCK = `
<!-- steno:start -->
## Spec-driven work (steno)
Specs live in \`.steno/specs/<slug>/\` (requirements.md, design.md, tasks.md). Use the \`steno-*\` skills in \`.agents/skills/\`.
Never read a whole spec: run \`steno status\`, \`steno next\`, \`steno ctx <task>\`, \`steno show <id>\`.
<!-- steno:end -->
`;

export function register(program: Command): void {
  program.command('init')
    .description('set up .steno/ and install skills for one or more agents')
    .option('-a, --agent <keys>', `comma list of: ${AGENTS.map(a => a.key).join(', ')}`, 'claude,codex')
    .option('--copy', 'copy skills into each agent dir instead of symlinking')
    .option('-f, --force', 'install even over edited skills or skills from a newer steno')
    .option('--no-agents-md', 'do not touch AGENTS.md')
    .option('--list-agents', 'print the agents init can set up and exit, touching nothing')
    .action((opts) => {
      const ctx = ctxFromOpts(program.opts());
      if (opts.listAgents) {
        const agents = AGENTS.map(({ key, label }) => ({ key, label }));
        // The widths follow the longest key and label, so a longer one added to the table keeps the columns straight.
        const width = (pick: (a: typeof AGENTS[number]) => string) => Math.max(...AGENTS.map(a => pick(a).length));
        const keyWidth = width(a => a.key), labelWidth = width(a => a.label);
        out(ctx, { agents }, () => AGENTS.map(a => `${a.key.padEnd(keyWidth)}  ${a.label.padEnd(labelWidth)}  ${a.skillsDir}/`).join('\n'));
        return;
      }
      // An explicit --root is taken as given, so a project nested inside another steno project
      // (an example, a monorepo package) can be initialised; without it, the nearest .steno/ upwards wins.
      const explicit = program.opts().root as string | undefined;
      const root = explicit ? resolve(explicit) : ctx.root;
      const keys = String(opts.agent).split(',').map(s => s.trim()).filter(Boolean);
      const bad = keys.filter(k => !agentByKey(k));
      if (bad.length) fail(`unknown agent(s): ${bad.join(', ')} (supported: ${AGENTS.map(a => a.key).join(', ')})`);
      // Find the skills before creating anything, so a missing skills folder fails cleanly without leaving a half-made .steno.
      const src = skillsSource();
      // Run again on a set-up project, init installs over the skills just as update does, so it refuses in the same
      // cases: otherwise an older steno would replace newer skills and restamp them, hiding that they were ever newer.
      // Checked before anything is created, so a refusal changes no file.
      const inputs = loadUpdateInputs(root, src, version);
      const plan = planUpdate(inputs, { force: !!opts.force });
      if ('refuse' in plan) throw refusalError(plan.refuse, inputs.stamp?.version, 'steno init');

      mkdirSync(join(root, '.steno', 'specs'), { recursive: true });
      mkdirSync(join(root, '.steno', 'steering'), { recursive: true });
      const cfgPath = join(root, '.steno', 'config.yaml');
      if (!existsSync(cfgPath)) writeFileSync(cfgPath, configTemplate());

      const backedUp = 'install' in plan ? backupSkills(root, plan.backup) : [];
      const { skills: installed, agents: linked, reviewers, copiedFallback } = installSkills(root, src, keys, () => opts.copy ? 'copy' : 'link', version);

      if (opts.agentsMd !== false) {
        const p = join(root, 'AGENTS.md');
        const cur = existsSync(p) ? readFileSync(p, 'utf8') : '';
        // The heading counts too: a formatter or a hand edit may have dropped the comment markers.
        if (!cur.includes('<!-- steno:start -->') && !/^## Spec-driven work \(steno\)\s*$/m.test(cur)) writeFileSync(p, (cur ? cur.trimEnd() + '\n' : '# Agent instructions\n') + AGENTS_MD_BLOCK);
      }

      // A broken config.yaml is the user's to fix: install the skills anyway, but never overwrite their file
      const cfg = readConfig(root);
      const warnings: string[] = [];
      if (cfg.unreadable) {
        warnings.push(`${cfg.unreadable}; left unchanged, so the agents were not recorded. Fix it and run steno init again`);
        process.stderr.write(`steno: warning: ${warnings[0]}\n`);
      } else saveConfig(root, { agents: [...new Set([...cfg.config.agents, ...keys])] });

      out(ctx, { root, skills: installed, agents: linked, reviewers, ...(backedUp.length ? { backedUp } : {}), ...(warnings.length ? { warnings } : {}) }, () => [
        `initialised ${relative(process.cwd(), root) || '.'}/.steno`,
        `skills (${installed.length}): ${installed.join(', ')}`,
        ...Object.entries(linked).map(([k, d]) => `  ${k.padEnd(11)} ${relative(root, d)}${agentByKey(k)?.note ? `  (${agentByKey(k)!.note})` : ''}`),
        ...Object.entries(reviewers).map(([k, names]) => `reviewers (${names.length}) for ${k}: ${relative(root, join(root, agentByKey(k)!.subagentsDir!))}/${REVIEWER_AGENT_PREFIX}*.md`),
        ...(backedUp.length ? [`kept your edited copies first: ${backedUp.join(', ')}`] : []),
        ...('install' in plan && plan.overwritten?.length ? [`overwrote your edits in ${plan.overwritten.join(', ')}`] : []),
        ...(copiedFallback ? ['symlinks are not allowed here, so skills were copied; re-run steno init after upgrading steno'] : []),
        'next: ask your agent to "generate steering" (steno-steer), then: steno new <feature-slug>',
      ].join('\n'));
    });
}
