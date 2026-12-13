// Checks for task 07.2 "A reusable workflow".
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jobs, steps, triggers } from '../lib/workflows.mjs';
import { PACKAGES, selfRef } from './07.common.mjs';
import { assertWorkflowSucceeded, includes, loadWorkflow, runtime } from './helpers.mjs';

const REUSABLE = '.github/workflows/m07-node-test.yml';
const CALLER = '.github/workflows/m07-ci.yml';

test('m07-node-test.yml is reusable, with a typed input and an output', () => {
  const doc = loadWorkflow(REUSABLE);
  const call = triggers(doc).workflow_call;
  assert.ok(call && typeof call === 'object', 'trigger on `workflow_call`');
  const wd = call.inputs?.['working-directory'];
  assert.equal(wd?.type, 'string', 'input `working-directory` with `type: string`');
  assert.equal(wd?.required, true, '`working-directory` is `required: true`');
  assert.match(String(call.outputs?.passed?.value ?? ''), /jobs\.[\w-]+\.outputs\.passed/, 'workflow output `passed`, mapped from a job output');
  const job = jobs(doc).find((j) => j.outputs?.passed);
  assert.ok(job, 'a job with an output `passed`');
  assert.match(String(job.outputs.passed), /steps\.[\w-]+\.outputs\./, 'the job output comes from a step output');
  assert.ok(steps(job).some((s) => selfRef(s.uses, '.github/actions/node-project')), 'reuse your 07.1 action inside the reusable workflow');
});

test('m07-ci.yml calls it for both packages and reports the results', () => {
  const doc = loadWorkflow(CALLER);
  assert.ok(includes(triggers(doc).pull_request?.branches, 'results'), '`pull_request` for `results`');
  const callers = jobs(doc).filter((j) => selfRef(j.uses, REUSABLE));
  assert.ok(callers.length >= 2, `call ${REUSABLE} from two jobs, one per package (\`uses: $/${REUSABLE}\`)`);
  for (const p of PACKAGES) {
    assert.ok(callers.some((j) => j.with?.['working-directory'] === p), `one call with \`working-directory: ${p}\``);
  }
  for (const j of callers) {
    assert.notEqual(j.secrets, 'inherit', `job "${j.id}": do not pass \`secrets: inherit\`; this workflow needs no secrets`);
    assert.ok(j.permissions && typeof j.permissions === 'object', `job "${j.id}": set \`permissions\` on the calling job; the called workflow can only reduce them`);
  }
  const report = jobs(doc).find((j) => !j.uses && callers.every((c) => includes(j.needs, c.id)));
  assert.ok(report, 'add a job that `needs` both calling jobs');
  const envs = JSON.stringify(steps(report).map((s) => s.env ?? {}));
  for (const c of callers) assert.ok(envs.includes(`needs.${c.id}.outputs.passed`), `read \`needs.${c.id}.outputs.passed\` (through env)`);
});

test('the caller ran green', runtime, () => assertWorkflowSucceeded(CALLER, 'Check the Actions tab.'));
