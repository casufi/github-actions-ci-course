// Checks for task 02.3 "Matrix builds".
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jobs, runScripts, steps, triggers } from '../lib/workflows.mjs';
import { assertWorkflowSucceeded, includes, loadWorkflow, runtime } from './helpers.mjs';

const FILE = '.github/workflows/m02-matrix.yml';
const PLAYGROUND = 'modules/02-contexts-and-expressions/playground';
const job = () => jobs(loadWorkflow(FILE)).find((j) => j.id === 'test');

test('runs for results, only when the playground or the workflow change', () => {
  const on = triggers(loadWorkflow(FILE));
  for (const event of ['pull_request', 'push']) {
    assert.ok(includes(on[event]?.branches, 'results'), `\`${event}\` for \`results\``);
    for (const p of [`${PLAYGROUND}/**`, FILE]) assert.ok(includes(on[event]?.paths, p), `\`${event}.paths\` should include '${p}'`);
  }
});

test('matrix over three Node.js versions on Ubuntu, plus one Windows run', () => {
  assert.ok(job(), 'add a job with the id `test`');
  const strategy = job().strategy ?? {};
  const m = strategy.matrix ?? {};
  const nodes = (m.node ?? []).map(String);
  for (const v of ['22', '24', '26']) assert.ok(nodes.includes(v), `matrix.node should include ${v}`);
  assert.ok(includes(m.os, 'ubuntu-latest'), 'matrix.os should include ubuntu-latest');
  assert.ok(
    (m.include ?? []).some((e) => e.os === 'windows-latest' && String(e.node) === '26'),
    'use `include` to add one combination: windows-latest with Node.js 26',
  );
  assert.equal(strategy['fail-fast'], false, 'set `fail-fast: false`, so one red cell does not cancel the others');
});

test('the job uses the matrix values', () => {
  assert.match(String(job()['runs-on']), /matrix\.os/, 'runs-on: ${{ matrix.os }}');
  assert.match(String(job().name ?? ''), /matrix\./, 'give the job a `name` that shows the matrix values');
  const setup = steps(job()).find((s) => String(s.uses ?? '').startsWith('actions/setup-node@'));
  assert.ok(setup, 'install Node.js with actions/setup-node');
  assert.match(String(setup.with?.['node-version'] ?? ''), /matrix\.node/, 'node-version: ${{ matrix.node }}');
  assert.match(runScripts(job()), new RegExp(`node --test ["']?${PLAYGROUND}/`), 'run the playground tests with node --test');
  assert.ok(Number.isInteger(job()['timeout-minutes']) && job()['timeout-minutes'] <= 15, 'timeout-minutes of 15 or less');
});

test('every matrix cell ran and passed on this PR', runtime, async () => {
  await assertWorkflowSucceeded(FILE, 'Check the `paths` filter: it must match the workflow file itself.');
});
