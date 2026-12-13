// Checks for task 01.1 "Hello, CI".
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jobs, runScripts, steps, triggers } from '../lib/workflows.mjs';
import { assertWorkflowSucceeded, includes, loadWorkflow, runtime } from './helpers.mjs';

const FILE = '.github/workflows/m01-hello.yml';

test('workflow has a name', () => {
  assert.ok(loadWorkflow(FILE).name, 'add a top-level `name`');
});

test('runs on pull requests and pushes to results', () => {
  const on = triggers(loadWorkflow(FILE));
  assert.ok(on.pull_request, 'add a `pull_request` trigger');
  assert.ok(includes(on.pull_request.branches, 'results'), '`pull_request` should be limited to `branches: [results]`');
  assert.ok(on.push, 'add a `push` trigger');
  assert.ok(includes(on.push.branches, 'results'), '`push` should be limited to `branches: [results]`');
});

test('has a "hello" job on an Ubuntu runner with a short timeout', () => {
  const job = jobs(loadWorkflow(FILE)).find((j) => j.id === 'hello');
  assert.ok(job, 'add a job with the id `hello`');
  assert.match(String(job['runs-on']), /^ubuntu-/, 'use a GitHub-hosted Ubuntu runner, for example `ubuntu-latest`');
  const t = job['timeout-minutes'];
  assert.ok(Number.isInteger(t) && t >= 1 && t <= 10, '`timeout-minutes` should be between 1 and 10');
});

test('checks out the code, prints the Node.js version and writes a job summary', () => {
  const job = jobs(loadWorkflow(FILE)).find((j) => j.id === 'hello');
  assert.ok(
    steps(job).some((s) => typeof s.uses === 'string' && s.uses.startsWith('actions/checkout@')),
    'add a step that uses `actions/checkout`',
  );
  const scripts = runScripts(job);
  assert.match(scripts, /node (--version|-v)\b/, 'add a step that runs `node --version`');
  assert.match(scripts, /GITHUB_STEP_SUMMARY/, 'add a step that appends Markdown to `$GITHUB_STEP_SUMMARY`');
});

test('the workflow actually ran and passed on this PR', runtime, async () => {
  await assertWorkflowSucceeded(FILE, 'Check the `pull_request` trigger and the Actions tab.');
});
