import { Command } from 'commander';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { backupSkills, currentMode, installSkills, loadUpdateInputs, planUpdate, readConfig, writeStamp, StenoError, type UpdateResult } from '@steno/core';
import { ctxFromOpts, out } from '../io.js';
import { UPDATE_HELP } from '../help.js';
import { collectUpdates, reportUpdates } from '../updates.js';
import { skillsSource } from './init.js';

declare const __STENO_VERSION__: string;
const version = __STENO_VERSION__;
const NPM_INSTALL = 'npm install -g steno-spec';

export function register(program: Command): void {
  program.command('update')
    .description("reinstall this project's steno skills from this steno")
    .option('-f, --force', 'install even over edited skills or skills from a newer steno')
    .option('--check', 'only report what is out of date; write nothing')
    .addHelpText('after', UPDATE_HELP)
    .action((opts) => {
      const ctx = ctxFromOpts(program.opts());
      const root = ctx.root;
      const { config, unreadable } = readConfig(root);
      if (!existsSync(join(root, '.steno')) || unreadable !== undefined)
        throw new StenoError('not-set-up', `${root} is not set up${unreadable ? ` (${unreadable})` : ''}; run steno init`, unreadable ? { reason: unreadable } : {});

      if (opts.check) {
        const updates = collectUpdates(ctx);
        out(ctx, { updated: [], updates } satisfies Omit<UpdateResult, 'protocolVersion'>, updates.length ? `${updates.length} thing${updates.length === 1 ? '' : 's'} out of date` : 'nothing is out of date', { versioned: true });
        reportUpdates(ctx, updates);
        return;
      }

      const src = skillsSource();
      const inputs = loadUpdateInputs(root, src, version);
      const plan = planUpdate(inputs, { force: !!opts.force });
      let result: Omit<UpdateResult, 'protocolVersion' | 'updates'>, text: string;
      if ('refuse' in plan) {
        const { reason, findings } = plan.refuse;
        if (reason === 'cli-older')
          throw new StenoError('failed', `this steno (${version}) is older than the one that installed the skills (${inputs.stamp!.version}): ${NPM_INSTALL}, or steno update --force`, { reason, findings });
        throw new StenoError('failed', `skills edited since steno installed them: ${findings.map(f => f.file).join(', ')}; steno update --force overwrites them`, { reason, findings });
      }
      if ('upToDate' in plan) {
        // The files already match; only a stale stamp is rewritten, so the out-of-date notice clears.
        if (plan.restamp) writeStamp(root, { version, skills: inputs.shipped });
        result = { updated: [], upToDate: true };
        text = 'skills are up to date';
      } else {
        const updated = Object.keys(inputs.shipped).filter(n => inputs.installed[n] !== inputs.shipped[n]).sort();
        const backedUp = backupSkills(root, plan.backup);
        const r = installSkills(root, src, config.agents, a => currentMode(root, a), version);
        result = { updated, ...(r.copiedFallback ? { copiedFallback: true as const } : {}), ...(backedUp.length ? { backedUp } : {}) };
        text = [
          updated.length ? `updated ${updated.join(', ')}` : 'reinstalled the skills',
          ...(backedUp.length ? [`kept your edited copies first: ${backedUp.join(', ')}`] : []),
          ...(r.copiedFallback ? ['symlinks are not allowed here, so the agent folders were copied instead'] : []),
        ].join('\n');
      }
      // Collected after the change, so a successful update never reports the skills it just refreshed.
      const updates = collectUpdates(ctx);
      out(ctx, { ...result, updates } satisfies Omit<UpdateResult, 'protocolVersion'>, text, { versioned: true });
      reportUpdates(ctx, updates);
    });
}
