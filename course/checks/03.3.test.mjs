// Checks for task 03.3 "Fix a pwn request (pull_request_target)".
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { jobs, listWorkflowFiles, readWorkflow, runScripts, steps, triggers } from '../lib/workflows.mjs';
import { assertWorkflowSucceeded, includes, loadWorkflow, pathsCover, permissionBlocks, runtime, writeScopes } from './helpers.mjs';

const TESTS = '.github/workflows/m03-pr-tests.yml';
const COMMENT = '.github/workflows/m03-pr-comment.yml';

test('the vulnerable workflow was not installed', () => {
  assert.ok(!existsSync('.github/workflows/pr-preview.yml'), 'do not copy pr-preview.yml into .github/workflows');
  for (const f of listWorkflowFiles()) {
    if (f.includes('/course-')) continue;
    assert.ok(!('pull_request_target' in triggers(readWorkflow(f))), `${f} uses pull_request_target; this task removes the need for it`);
  }
});

test('m03-pr-tests.yml: unprivileged tests on pull_request', () => {
  const doc = loadWorkflow(TESTS);
  assert.deepEqual(Object.keys(triggers(doc)), ['pull_request'], 'trigger only on `pull_request`');
  const paths = triggers(doc).pull_request?.paths;
  assert.ok(Array.isArray(paths), 'add a `paths:` filter, so these tests and their comment run only for module 03');
  assert.ok(pathsCover(paths, 'modules/03-permissions-and-security/playground/test/greet.test.mjs'), '`paths` must include `modules/03-permissions-and-security/playground/**`');
  assert.ok(pathsCover(paths, TESTS) && pathsCover(paths, COMMENT), '`paths` must include `.github/workflows/m03-pr-*.yml`, or it will not run on this PR');
  assert.ok(!pathsCover(paths, 'modules/08-capstone-changelog/playground/CHANGELOG.md'), '`paths` must not match other modules');
  for (const [where, perm] of permissionBlocks(doc, jobs(doc))) assert.deepEqual(writeScopes(perm), [], `${where}: read-only`);
  const all = jobs(doc).flatMap((j) => steps(j));
  assert.ok(all.some((s) => String(s.uses ?? '').startsWith('actions/upload-artifact@')), 'upload the result (and the PR number) as an artifact');
  assert.match(jobs(doc).map(runScripts).join('\n'), /node --test/, 'run the playground tests');
});

test('m03-pr-comment.yml: privileged, but never touches PR code', () => {
  const doc = loadWorkflow(COMMENT);
  const tests = loadWorkflow(TESTS);
  const wr = triggers(doc).workflow_run;
  assert.ok(wr, 'trigger on `workflow_run`');
  assert.ok(includes(wr.workflows, tests.name), `\`workflow_run.workflows\` should list "${tests.name}" (the name of m03-pr-tests.yml)`);
  assert.ok(includes(wr.types, 'completed'), '`types: [completed]`');

  const all = jobs(doc);
  assert.ok(!all.flatMap(steps).some((s) => String(s.uses ?? '').startsWith('actions/checkout@')), 'no checkout at all: this workflow needs no code');
  const scopes = all.flatMap((j) => writeScopes(j.permissions));
  assert.deepEqual(scopes, ['pull-requests'], 'the only write scope is `pull-requests: write`, on the job');
  assert.deepEqual(writeScopes(doc.permissions), [], 'top level: no write scopes');
  assert.ok(all.some((j) => j.permissions?.actions === 'read'), 'downloading another run\'s artifact needs `actions: read`');

  const download = all.flatMap(steps).find((s) => String(s.uses ?? '').startsWith('actions/download-artifact@'));
  assert.ok(download, 'download the artifact with actions/download-artifact');
  assert.match(String(download.with?.['run-id'] ?? ''), /github\.event\.workflow_run\.id/, '`run-id: ${{ github.event.workflow_run.id }}`');

  assert.ok(all.some((j) => /github\.event\.workflow_run\.(event|conclusion)/.test(String(j.if ?? ''))), 'a job-level `if` on the triggering run (event or conclusion)');
  assert.match(all.map(runScripts).join('\n'), /\^\[0-9\]\+\$|\^\\d\+\$|isInteger|isSafeInteger/, 'validate the PR number from the artifact before using it: it is untrusted input');
});

test('the test workflow ran and passed on this PR', runtime, async () => {
  await assertWorkflowSucceeded(TESTS, 'Check the Actions tab.');
});
