// Checks for task 04.1 "setup-node, .nvmrc and the npm cache".
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { jobs, runScripts, steps, triggers } from '../lib/workflows.mjs';
import { assertWorkflowSucceeded, includes, loadWorkflow, runtime } from './helpers.mjs';

const FILE = '.github/workflows/m04-node.yml';
const PG = 'modules/04-node-in-ci/playground';
const job = () => jobs(loadWorkflow(FILE)).find((j) => j.id === 'build');

test('the playground pins its Node.js version in .nvmrc', () => {
  assert.ok(existsSync(`${PG}/.nvmrc`), `create ${PG}/.nvmrc`);
  const v = readFileSync(`${PG}/.nvmrc`, 'utf8').trim();
  assert.match(v, /^(v?(2[4-9]|[3-9]\d)(\.\d+){0,2}|lts\/[\w*-]+)$/, `.nvmrc should name Node.js 24 or newer (or an lts/ alias), got "${v}"`);
});

test('runs for results when the playground or the workflow change', () => {
  const on = triggers(loadWorkflow(FILE));
  for (const event of ['pull_request', 'push']) {
    assert.ok(includes(on[event]?.branches, 'results'), `\`${event}\` for \`results\``);
    for (const p of [`${PG}/**`, FILE]) assert.ok(includes(on[event]?.paths, p), `\`${event}.paths\` should include '${p}'`);
  }
});

test('setup-node reads .nvmrc and caches npm for the playground lockfile', () => {
  assert.ok(job(), 'add a job with the id `build`');
  const setup = steps(job()).find((s) => String(s.uses ?? '').startsWith('actions/setup-node@v7'));
  assert.ok(setup, 'use actions/setup-node@v7');
  assert.equal(setup.with?.['node-version-file'], `${PG}/.nvmrc`, `node-version-file: ${PG}/.nvmrc`);
  assert.equal(setup.with?.cache, 'npm', 'cache: npm');
  assert.equal(setup.with?.['cache-dependency-path'], `${PG}/package-lock.json`, `cache-dependency-path: ${PG}/package-lock.json (the lockfile is not in the repo root)`);
});

test('installs with npm ci and runs npm test inside the playground', () => {
  const scripts = runScripts(job());
  assert.match(scripts, /\bnpm ci\b/, 'run `npm ci`');
  assert.match(scripts, /\bnpm (test|run test|t)\b/, 'run `npm test`');
  const wd = job().defaults?.run?.['working-directory'] ?? steps(job()).find((s) => /npm ci/.test(String(s.run ?? '')))?.['working-directory'];
  assert.equal(wd, PG, `run npm in ${PG} (defaults.run.working-directory or working-directory on the step)`);
});

test('the workflow ran and passed on this PR', runtime, async () => {
  await assertWorkflowSucceeded(FILE, 'Check the `paths` filter and the Actions tab.');
});
