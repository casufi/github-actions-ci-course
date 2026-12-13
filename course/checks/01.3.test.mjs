// Checks for task 01.3 "A pipeline: needs, path filters, concurrency".
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jobs, runScripts, triggers } from '../lib/workflows.mjs';
import { assertWorkflowSucceeded, includes, loadWorkflow, runtime } from './helpers.mjs';

const FILE = '.github/workflows/m01-pipeline.yml';
const PLAYGROUND = 'modules/01-workflow-basics/playground';
const PATHS = [`${PLAYGROUND}/**`, FILE];

test('runs on pull requests and pushes to results, only when relevant files change', () => {
  const on = triggers(loadWorkflow(FILE));
  for (const event of ['pull_request', 'push']) {
    assert.ok(on[event], `add a \`${event}\` trigger`);
    assert.ok(includes(on[event].branches, 'results'), `limit \`${event}\` to \`branches: [results]\``);
    for (const p of PATHS) assert.ok(includes(on[event].paths, p), `\`${event}.paths\` should include '${p}'`);
  }
});

test('concurrency: one run per workflow and PR/branch, cancelling only on PRs', () => {
  const c = loadWorkflow(FILE).concurrency;
  assert.ok(c && typeof c === 'object', 'add a workflow-level `concurrency` block with `group` and `cancel-in-progress`');
  assert.match(String(c.group), /github\.workflow/, 'include `github.workflow` in the group, so other workflows are not cancelled');
  assert.match(
    String(c.group),
    /github\.(head_ref|ref\b|event\.pull_request\.number)/,
    'include the PR or branch in the group, so different PRs do not cancel each other',
  );
  assert.equal(typeof c['cancel-in-progress'], 'string', '`cancel-in-progress` should be an expression, not a plain true/false');
  assert.match(
    c['cancel-in-progress'],
    /github\.event_name\s*==\s*'pull_request'/,
    "cancel only for pull requests: use `github.event_name == 'pull_request'`",
  );
});

test('lint runs first, test waits for it', () => {
  const all = jobs(loadWorkflow(FILE));
  const lint = all.find((j) => j.id === 'lint');
  const testJob = all.find((j) => j.id === 'test');
  assert.ok(lint && testJob, 'add jobs with the ids `lint` and `test`');
  assert.ok(includes(testJob.needs, 'lint'), '`test` should declare `needs: lint`');
  for (const j of [lint, testJob]) {
    const t = j['timeout-minutes'];
    assert.ok(Number.isInteger(t) && t >= 1 && t <= 10, `job "${j.id}": timeout-minutes between 1 and 10`);
  }
  assert.match(runScripts(lint), new RegExp(`node ["']?${PLAYGROUND}/lint\\.mjs`), `lint should run \`node ${PLAYGROUND}/lint.mjs\``);
  assert.match(
    runScripts(testJob),
    new RegExp(`node --test ["']?${PLAYGROUND}/`),
    `test should run \`node --test "${PLAYGROUND}/*.test.mjs"\``,
  );
});

test('the pipeline ran and passed on this PR', runtime, async () => {
  await assertWorkflowSucceeded(FILE, 'Check the `paths` filter: it must match the workflow file itself.');
});
