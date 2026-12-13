// Checks for task 02.1 "Conditions with if".
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jobs, steps, triggers } from '../lib/workflows.mjs';
import { assertWorkflowSucceeded, includes, loadWorkflow, runtime } from './helpers.mjs';

const FILE = '.github/workflows/m02-conditions.yml';
const job = () => jobs(loadWorkflow(FILE)).find((j) => j.id === 'report');
const ifs = () => steps(job()).map((s) => String(s.if ?? ''));

test('runs on pull requests and pushes to results', () => {
  const on = triggers(loadWorkflow(FILE));
  assert.ok(includes(on.pull_request?.branches, 'results'), 'add `pull_request` for `results`');
  assert.ok(includes(on.push?.branches, 'results'), 'add `push` for `results`');
});

test('job "report" skips draft pull requests', () => {
  assert.ok(job(), 'add a job with the id `report`');
  assert.match(String(job().if ?? ''), /github\.event\.pull_request\.draft/, 'add a job-level `if` that uses `github.event.pull_request.draft`');
  const t = job()['timeout-minutes'];
  assert.ok(Number.isInteger(t) && t <= 10, '`timeout-minutes` of 10 or less');
});

test('steps that run only for one event type', () => {
  assert.ok(ifs().some((c) => /github\.event_name\s*==\s*'pull_request'/.test(c)), "a step with `if: github.event_name == 'pull_request'`");
  assert.ok(ifs().some((c) => /github\.event_name\s*==\s*'push'/.test(c)), "a step with `if: github.event_name == 'push'`");
});

test('status functions: one step on failure, one always', () => {
  assert.ok(ifs().some((c) => /\bfailure\(\)/.test(c)), 'a step with `if: failure()`');
  assert.ok(ifs().some((c) => /\balways\(\)/.test(c)), 'a step with `if: always()`');
});

test('an optional secret gates a step through env, and a variable has a fallback', () => {
  const envs = JSON.stringify([loadWorkflow(FILE).env, job().env, ...steps(job()).map((s) => s.env)]);
  assert.match(envs, /secrets\.DEMO_TOKEN/, 'map `secrets.DEMO_TOKEN` into `env`');
  assert.ok(ifs().some((c) => /env\.DEMO_TOKEN/.test(c)), "gate a step on `env.DEMO_TOKEN != ''`");
  assert.ok(!ifs().some((c) => /secrets\./.test(c)), '`secrets` cannot be used in `if` directly');
  assert.match(envs, /vars\.GREETING\s*\|\|/, "use `vars.GREETING || '<fallback>'` in `env`");
});

test('the workflow ran and passed on this PR', runtime, async () => {
  await assertWorkflowSucceeded(FILE, 'Is the PR a draft? The job skips drafts by design: mark it ready for review.');
});
