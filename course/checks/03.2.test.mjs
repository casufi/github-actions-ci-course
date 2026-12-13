// Checks for task 03.2 "Fix a script injection".
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { UNTRUSTED_EXPRESSION } from '../lib/hygiene.mjs';
import { jobs, steps, triggers } from '../lib/workflows.mjs';
import { assertWorkflowSucceeded, includes, loadWorkflow, permissionBlocks, pr, runtime, writeScopes } from './helpers.mjs';

const FILE = '.github/workflows/m03-greet.yml';
const job = () => jobs(loadWorkflow(FILE)).find((j) => j.id === 'greet');

test('same triggers as the original', () => {
  const on = triggers(loadWorkflow(FILE));
  assert.ok(includes(on.pull_request?.branches, 'results'), '`pull_request` for `results`');
  assert.ok(includes(on.pull_request?.types, 'edited'), 'keep `edited` in `types`, so title changes re-run it');
});

test('no untrusted expression is pasted into any script', () => {
  assert.ok(job(), 'keep the job id `greet`');
  for (const s of steps(job())) {
    for (const code of [s.run, s.with?.script]) {
      if (typeof code !== 'string') continue;
      const m = UNTRUSTED_EXPRESSION.exec(code);
      assert.ok(!m, `step "${s.name ?? ''}" still contains \`${m?.[0]}\``);
    }
  }
});

test('title, body and branch reach the scripts through env', () => {
  const envs = JSON.stringify([job().env, ...steps(job()).map((s) => s.env)]);
  for (const expr of ['github.event.pull_request.title', 'github.event.pull_request.body', 'github.head_ref']) {
    assert.ok(envs.includes(expr), `map \`${expr}\` into \`env\``);
  }
});

test('keeps the original behaviour', () => {
  const all = steps(job());
  assert.ok(all.some((s) => /WIP/.test(String(s.run ?? ''))), 'still warn about WIP titles');
  assert.ok(all.some((s) => /wc -l/.test(String(s.run ?? ''))), 'still count body lines');
  const gs = all.find((s) => String(s.uses ?? '').startsWith('actions/github-script@'));
  assert.ok(gs, 'keep the github-script step');
  assert.doesNotMatch(String(gs.with?.script ?? ''), /\$\{\{/, 'no `${{ }}` inside `script`: read `context.payload` or `process.env` instead');
});

test('drops the write permission nobody used', () => {
  const doc = loadWorkflow(FILE);
  for (const [where, perm] of permissionBlocks(doc, jobs(doc))) {
    assert.deepEqual(writeScopes(perm), [], `${where}: this workflow writes nothing; remove write scopes`);
  }
});

test('survives a hostile PR title', runtime, async () => {
  const { title } = await pr.get();
  assert.ok(title.includes('"') && title.includes('$('), 'put a payload in the PR title, for example: [03.2] Fix "injection" $(whoami)');
  await assertWorkflowSucceeded(FILE, 'Check the Actions tab.');
});
