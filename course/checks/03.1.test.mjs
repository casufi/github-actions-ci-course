// Checks for task 03.1 "Least-privilege GITHUB_TOKEN".
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkHygiene } from '../lib/hygiene.mjs';
import { jobs, listWorkflowFiles, runScripts, steps, triggers } from '../lib/workflows.mjs';
import { assertWorkflowSucceeded, includes, loadWorkflow, pr, runtime, writeScopes } from './helpers.mjs';

const FILE = '.github/workflows/m03-token.yml';

test('every one of your workflows declares read-only top-level permissions', () => {
  const findings = checkHygiene(listWorkflowFiles(), '03').filter((f) => f.rule === 'explicit-permissions');
  assert.deepEqual(findings.map((f) => `${f.file}: ${f.message}`), []);
});

test('m03-token.yml starts from zero permissions', () => {
  const doc = loadWorkflow(FILE);
  assert.ok(includes(triggers(doc).pull_request?.branches, 'results'), 'trigger on `pull_request` for `results`');
  assert.deepEqual(doc.permissions, {}, 'set `permissions: {}` at the top level: no scopes at all by default');
});

test('job "comment" asks for exactly one write scope', () => {
  const job = jobs(loadWorkflow(FILE)).find((j) => j.id === 'comment');
  assert.ok(job, 'add a job with the id `comment`');
  assert.deepEqual(writeScopes(job.permissions), ['pull-requests'], 'the job needs `pull-requests: write` and nothing else that writes');
  assert.ok(!steps(job).some((s) => String(s.uses ?? '').startsWith('actions/checkout@')), 'this job does not need the code: no checkout, no `contents` scope');
});

test('posts or updates one sticky comment with gh', () => {
  const job = jobs(loadWorkflow(FILE)).find((j) => j.id === 'comment');
  const scripts = runScripts(job);
  assert.match(scripts, /gh pr comment/, 'use `gh pr comment`');
  assert.match(scripts, /--edit-last/, 'update the previous comment instead of adding a new one each push (`--edit-last`)');
  assert.match(scripts, /--create-if-none/, 'create it the first time (`--create-if-none`)');
  const envs = JSON.stringify([job.env, ...steps(job).map((s) => s.env)]);
  assert.match(envs, /GH_TOKEN/, 'gh reads its token from `GH_TOKEN`');
});

test('the workflow ran, passed and left a comment', runtime, async () => {
  await assertWorkflowSucceeded(FILE, 'Check the Actions tab.');
  const comments = await pr.comments();
  assert.ok(
    comments.some((c) => c.user?.login === 'github-actions[bot]'),
    'no comment from github-actions[bot] on this PR yet',
  );
});
