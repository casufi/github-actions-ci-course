// Checks for task 06.1 "Commit from a workflow".
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { steps } from '../lib/workflows.mjs';
import { GENERATED, FILE, assertRunsOk, autofixJob } from './06.common.mjs';
import { prCommits, prWorkflowRuns, runtime } from './helpers.mjs';

test('m06-autofix.yml regenerates the file and pushes to the PR branch', () => {
  const { scripts } = autofixJob();
  assert.match(scripts, /github-actions\[bot\]/, 'commit as github-actions[bot]');
});

test('it uses the built-in GITHUB_TOKEN', () => {
  const { job } = autofixJob();
  assert.ok(!steps(job).some((s) => String(s.uses ?? '').startsWith('actions/create-github-app-token@')), 'no App token yet: that is task 06.2');
});

test('the bot ran and committed the regenerated file', runtime, async () => {
  assertRunsOk(await prWorkflowRuns(FILE));
  const commits = await prCommits();
  const bot = commits.filter((c) => c.name === 'github-actions[bot]' && c.files.includes(GENERATED));
  assert.ok(bot.length, `no commit by github-actions[bot] that changes ${GENERATED}. Add or change a file in data/ so the output is stale.`);
});
