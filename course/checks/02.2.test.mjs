// Checks for task 02.2 "Outputs between steps and jobs".
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jobs, runScripts, steps, triggers } from '../lib/workflows.mjs';
import { assertWorkflowSucceeded, includes, loadWorkflow, runtime } from './helpers.mjs';

const FILE = '.github/workflows/m02-outputs.yml';
const PKG = 'modules/02-contexts-and-expressions/playground/package.json';
const find = (id) => jobs(loadWorkflow(FILE)).find((j) => j.id === id);

test('runs on pull requests and pushes to results', () => {
	const on = triggers(loadWorkflow(FILE));
	assert.ok(includes(on.pull_request?.branches, 'results'), 'add `pull_request` for `results`');
	assert.ok(includes(on.push?.branches, 'results'), 'add `push` for `results`');
});

test('job "prepare" computes values in a step and exposes them as job outputs', () => {
	const prepare = find('prepare');
	assert.ok(prepare, 'add a job with the id `prepare`');
	const scripts = runScripts(prepare);
	assert.ok(scripts.includes(PKG), `read the version from ${PKG}, with that full path in the script`);
	assert.match(scripts, /GITHUB_OUTPUT/, 'write step outputs to `$GITHUB_OUTPUT`');
	assert.match(scripts, /GITHUB_ENV/, 'share a variable with later steps through `$GITHUB_ENV`');
	assert.ok(
		steps(prepare).some((s) => s.id),
		'give the step that sets outputs an `id`',
	);
	for (const key of ['version', 'short_sha']) {
		assert.match(
			String(prepare.outputs?.[key] ?? ''),
			/steps\.[\w-]+\.outputs\./,
			`job output \`${key}\` should come from \`steps.<id>.outputs\``,
		);
	}
});

// Before 1.6.2 the second job was called `use`, which reads like the `uses:` keyword. Both ids pass.
test('job "report" waits for prepare and reads its outputs through env', () => {
	const use = find('report') ?? find('use');
	assert.ok(use, 'add a job with the id `report`');
	assert.ok(includes(use.needs, 'prepare'), `\`${use.id}\` needs \`prepare\``);
	const envs = JSON.stringify([use.env, ...steps(use).map((s) => s.env)]);
	assert.match(envs, /needs\.prepare\.outputs\.version/, 'map `needs.prepare.outputs.version` into `env`');
	assert.match(envs, /needs\.prepare\.outputs\.short_sha/, 'map `needs.prepare.outputs.short_sha` into `env`');
	assert.match(runScripts(use), /GITHUB_STEP_SUMMARY/, 'append both values to `$GITHUB_STEP_SUMMARY` (the job summary)');
});

test('every job has a short timeout', () => {
	for (const j of jobs(loadWorkflow(FILE))) {
		assert.ok(
			Number.isInteger(j['timeout-minutes']) && j['timeout-minutes'] <= 10,
			`job "${j.id}": timeout-minutes of 10 or less`,
		);
	}
});

test('the workflow ran and passed on this PR', runtime, async () => {
	await assertWorkflowSucceeded(FILE, 'Check the Actions tab.');
});
