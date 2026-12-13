// The constants and small functions every host shares: the server's request names, the reopen wording, where a
// project keeps its documents, and how each agent takes a skill call.
import { describe, it, expect } from 'vitest';
import { REQUESTS, TREE_CHANGED } from '../../src/host/requests.js';
import {
  agentStenoWarning, installCommand, newerSkillsNotice, refreshedMessage, refreshRefusal, reopenWording, reopenedMessage, skillsNotices,
} from '../../src/host/wording.js';
import type { StructuredError, UpdateFinding } from '../../src/contract.js';
import { DEFAULT_STEERING_DIR, documentPath, specsDir, steeringDir } from '../../src/host/paths.js';
import { callForm } from '../../src/host/calls.js';

describe('requests', () => {
  it('names the server\'s requests and its change notice', () => {
    expect(REQUESTS).toEqual({
      specTree: 'steno/specTree', taskDone: 'steno/taskDone', taskReopen: 'steno/taskReopen',
      approve: 'steno/approve', specReopen: 'steno/specReopen',
    });
    expect(TREE_CHANGED).toBe('steno/treeChanged');
  });
});

describe('reopen wording', () => {
  it('asks before reopening a task and says the code stays', () => {
    expect(reopenWording({ spec: 'auth', task: 'T3.1' }))
      .toEqual({ title: 'Reopen T3.1 of auth?', body: 'steno marks the task open again; the code it wrote stays as it is.' });
  });

  it('asks before reopening a spec and says its approvals and finished tasks stay', () => {
    expect(reopenWording({ spec: 'auth' })).toEqual({
      title: 'Reopen auth?', body: 'steno moves the spec back to execution so you can add tasks; its approvals and finished tasks stay.',
    });
  });

  it('confirms a reopened task, and tells a reopened spec what to do next', () => {
    expect(reopenedMessage({ spec: 'auth', task: 'T3.1' })).toBe('T3.1 of auth is open again.');
    expect(reopenedMessage({ spec: 'auth' })).toBe('auth is open again. Add tasks to tasks.md, then run them.');
  });
});

describe('paths', () => {
  it('falls back to the default folders when the tree names none', () => {
    expect(specsDir()).toBe('.steno/specs');
    expect(specsDir({})).toBe('.steno/specs');
    expect(steeringDir(undefined)).toBe(DEFAULT_STEERING_DIR);
    expect(DEFAULT_STEERING_DIR).toBe('.steno/steering');
  });

  it('takes the folders the project config names', () => {
    expect(specsDir({ specsDir: 'docs/specs' })).toBe('docs/specs');
    expect(steeringDir({ steeringDir: 'docs/steering' })).toBe('docs/steering');
  });

  it('gives a document\'s project-relative path with /', () => {
    expect(documentPath(undefined, 'auth', 'tasks.md')).toBe('.steno/specs/auth/tasks.md');
    expect(documentPath({ specsDir: 'docs/specs/' }, 'auth', 'design.md')).toBe('docs/specs/auth/design.md');
  });
});

describe('callForm', () => {
  it('gives Claude a slash command, Codex a dollar one, and every other agent a plain sentence', () => {
    expect(callForm('claude')).toBe('slash');
    expect(callForm('codex')).toBe('dollar');
    for (const agent of ['opencode', 'gemini', '', undefined]) expect(callForm(agent)).toBe('plain');
  });
});

describe('skills notices', () => {
  const outdated: UpdateFinding = { kind: 'skills-outdated', message: 'm', command: 'steno update', skills: ['steno-run', 'steno-spec'] };
  const differs: UpdateFinding = { kind: 'agent-folder-differs', message: 'm', command: 'steno update', folder: '.claude/skills', skills: ['steno-design', 'steno-run'] };

  it('gives outdated skills and differing agent folders one notice, with every name once and a refresh', () => {
    expect(skillsNotices([outdated, differs], 'paseo')).toEqual([
      { text: 'steno skills in this project are out of date (steno-design, steno-run, steno-spec).', refresh: true },
    ]);
  });

  it('offers no refresh when any finding needs --force, since the refresh would be refused, and names the pinned command', () => {
    const outdated: UpdateFinding = { kind: 'skills-outdated', message: 'm', command: 'steno update', skills: ['steno-spec'] };
    const edited: UpdateFinding = { kind: 'agent-folder-differs', message: 'm', command: 'steno update --force', folder: '.cursor/skills', skills: ['steno-run'] };
    expect(skillsNotices([outdated, edited], 'orca', '0.3.0')).toEqual([{
      text: "steno skills in this project differ from this plugin's (steno-run, steno-spec), and some were edited since steno installed them, so a refresh would be refused. Run `npx steno-spec@0.3.0 update --force` to overwrite them with this plugin's skills.",
      refresh: false,
    }]);
    expect(skillsNotices([edited], 'vscode')[0].text).toContain('Run `steno update --force` to overwrite them.');
  });

  it('sends each plugin to its own store when the skills come from a newer steno, with no refresh', () => {
    const newer: UpdateFinding = { kind: 'cli-older-than-skills', message: 'm', command: 'c', current: '0.2.0', latest: '0.3.0' };
    expect(skillsNotices([newer], 'vscode')).toEqual([
      { text: 'This project\'s skills come from a newer steno. Update the steno extension from the Visual Studio Marketplace or Open VSX.', refresh: false },
    ]);
    expect(newerSkillsNotice('paseo')).toContain('Update the steno plugin from Paseo plugins.');
    expect(newerSkillsNotice('orca')).toContain('Update the steno plugin from Orca plugins.');
  });

  it('shows nothing for a newer release, which a plugin gets through its store', () => {
    expect(skillsNotices([{ kind: 'newer-release', message: 'm', command: 'npm install -g steno-spec' }], 'orca')).toEqual([]);
  });

  it('says what a refresh rewrote, or that the skills were up to date', () => {
    expect(refreshedMessage({ updated: ['steno-run', 'steno-spec'] })).toBe('Updated the steno skills: steno-run, steno-spec.');
    expect(refreshedMessage({ updated: [], upToDate: true })).toBe('steno skills are up to date.');
  });

  it('says where edited copies were kept when a refresh set them aside', () => {
    expect(refreshedMessage({ updated: ['steno-run'], backedUp: ['.steno/skills-backup/.agents/skills/steno-run'] }))
      .toBe('Updated the steno skills: steno-run. Your edited copies were kept first: .steno/skills-backup/.agents/skills/steno-run.');
  });

  it('names agent keys this steno does not know, with no Refresh skills action, since a refresh cannot help', () => {
    const found = [{ kind: 'unknown-agent' as const, message: 'm', command: 'npm install -g steno-spec', agents: ['nobody'] }];
    expect(skillsNotices(found, 'paseo')).toEqual([{
      text: '.steno/config.yaml names agents this steno does not know (nobody), so they get no skills. Update the steno plugin from Paseo plugins, or fix the name.',
      refresh: false,
    }]);
  });

  it('names edited skills and the command that overwrites them when a refresh is refused', () => {
    const error: StructuredError = {
      protocolVersion: 1, code: 'failed', message: 'x', reason: 'edited-skills',
      findings: [{ file: '.agents/skills/steno-run', line: 1, severity: 'error', rule: 'skills/edited', message: 'edited' }],
    };
    expect(refreshRefusal(error, 'orca', '0.4.0')).toBe('These steno skills were edited since steno installed them: .agents/skills/steno-run. Run `npx steno-spec@0.4.0 update --force` to overwrite them with this plugin\'s skills.');
    expect(refreshRefusal(error, 'vscode', '0.4.0')).toMatch(/with this extension's skills\.$/);
    expect(refreshRefusal(error, 'paseo', undefined)).toMatch(/Run `steno update --force` to overwrite them\.$/);
    expect(refreshRefusal({ ...error, reason: 'cli-older', findings: [] }, 'paseo', '0.4.0')).toBe(newerSkillsNotice('paseo'));
    expect(refreshRefusal({ protocolVersion: 1, code: 'not-set-up', message: 'run steno init' }, 'vscode', '0.4.0')).toBe('run steno init');
  });
});

describe('agentStenoWarning', () => {
  const bundled = '0.2.0';
  const install = installCommand(bundled);

  it('pins the install command to the bundled version and says nothing when the agents\' steno matches', () => {
    expect(install).toBe('npm install -g steno-spec@0.2.0');
    expect(agentStenoWarning({ found: true, protocol: 1, version: '0.2.0', matches: true, bundled }, 'orca')).toBeUndefined();
  });

  it('names the bundled version when the agents have no steno, or an older or different one', () => {
    expect(agentStenoWarning({ found: false, matches: false, bundled }, 'orca')).toBe(`Your coding agents have no steno command. This plugin bundles 0.2.0. Install it: ${install}`);
    expect(agentStenoWarning({ found: true, protocol: 1, version: '0.1.4', matches: false, bundled }, 'orca'))
      .toBe(`The steno your coding agents run is 0.1.4, older than this plugin's 0.2.0. Install the current one: ${install}`);
    expect(agentStenoWarning({ found: true, protocol: 2, version: '0.9.0', matches: false, bundled }, 'paseo'))
      .toBe(`The steno your coding agents run, 0.9.0, speaks protocol 2, not protocol 1 like this plugin (0.2.0). Install the current one: ${install}`);
    expect(agentStenoWarning({ found: true, matches: false, bundled }, 'orca')).toContain('speaks an unknown protocol');
  });

  it('calls itself an extension in VS Code and a plugin elsewhere', () => {
    const older = { found: true, protocol: 1, version: '0.1.4', matches: false, bundled };
    expect(agentStenoWarning({ found: false, matches: false, bundled }, 'vscode')).toContain('This extension bundles 0.2.0.');
    expect(agentStenoWarning(older, 'vscode')).toContain("older than this extension's 0.2.0");
    expect(agentStenoWarning(older, 'paseo')).toContain("older than this plugin's 0.2.0");
  });
});
