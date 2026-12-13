// Checks for task 07.1 "A composite action".
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jobs, runScripts, steps, triggers } from '../lib/workflows.mjs';
import { ACTION, PACKAGES, loadYaml } from './07.common.mjs';
import { assertWorkflowSucceeded, includes, loadWorkflow, runtime } from './helpers.mjs';

const FILE = '.github/workflows/m07-composite.yml';
const action = () => loadYaml(ACTION, `The composite action ${ACTION}`);

test('the action has metadata, typed inputs and an output', () => {
  const a = action();
  assert.ok(a.name && a.description, 'give the action a `name` and a `description`');
  assert.equal(a.runs?.using, 'composite', '`runs.using: composite`');
  const wd = a.inputs?.['working-directory'];
  assert.ok(wd?.description, 'declare an input `working-directory` with a description');
  assert.ok(wd.required === true || wd.default !== undefined, '`working-directory` is required (or has a default)');
  const nvf = a.inputs?.['node-version-file'];
  assert.ok(nvf?.default, 'declare an input `node-version-file` with a default, for example `.nvmrc`');
  const out = a.outputs?.['node-version'];
  assert.match(String(out?.value ?? ''), /steps\.[\w-]+\.outputs\.node-version/, 'declare an output `node-version` whose `value` comes from the setup-node step');
});

test('the action sets up Node.js with a cache, and installs with npm ci', () => {
  const s = action().runs?.steps ?? [];
  const setup = s.find((x) => String(x.uses ?? '').startsWith('actions/setup-node@v7'));
  assert.ok(setup?.id, 'use actions/setup-node@v7 in a step with an `id`');
  assert.match(String(setup.with?.['node-version-file'] ?? ''), /inputs\.node-version-file/, 'node-version-file from the input');
  assert.equal(setup.with?.cache, 'npm', 'cache: npm');
  assert.match(String(setup.with?.['cache-dependency-path'] ?? ''), /inputs\.working-directory.*package-lock\.json/, 'cache-dependency-path: the package-lock.json in the working directory');
  const install = s.find((x) => /\bnpm ci\b/.test(String(x.run ?? '')));
  assert.ok(install, 'run `npm ci`');
  assert.match(String(install['working-directory'] ?? ''), /inputs\.working-directory/, 'run npm ci in `working-directory: ${{ inputs.working-directory }}`');
});

test('every run step declares a shell, and no input is pasted into a script', () => {
  for (const [i, x] of (action().runs?.steps ?? []).entries()) {
    if (typeof x.run !== 'string') continue;
    assert.ok(x.shell, `step ${x.name ?? i + 1}: composite run steps must set \`shell\``);
    assert.doesNotMatch(x.run, /\$\{\{\s*inputs\./, `step ${x.name ?? i + 1}: pass inputs through \`env\` (or \`working-directory\`), not into the script`);
  }
});

test('m07-composite.yml tests both packages with the action', () => {
  const doc = loadWorkflow(FILE);
  assert.ok(includes(triggers(doc).pull_request?.branches, 'results'), '`pull_request` for `results`');
  const job = jobs(doc).find((j) => j.id === 'test');
  assert.ok(job, 'add a job with the id `test`');
  const cells = JSON.stringify(job.strategy?.matrix ?? {});
  for (const p of PACKAGES) assert.ok(cells.includes(p), `the matrix should include '${p}'`);
  const all = steps(job);
  const use = all.find((x) => String(x.uses ?? '').trim() === '$/.github/actions/node-project');
  assert.ok(use, 'call the action with the self-repository reference `uses: $/.github/actions/node-project`');
  assert.ok(use.id, 'give the action step an `id`, to read its output');
  assert.match(String(use.with?.['working-directory'] ?? ''), /matrix\./, 'pass the package from the matrix as `working-directory`');
  assert.match(runScripts(job), /\bnpm (test|t|run test)\b/, 'run `npm test`');
  assert.match(JSON.stringify(all.map((x) => x.env ?? {})), new RegExp(`steps\\.${use.id}\\.outputs\\.node-version`), "use the action's `node-version` output in a later step (through env)");
});

test('the workflow ran green', runtime, () => assertWorkflowSucceeded(FILE, 'Check the Actions tab.'));
