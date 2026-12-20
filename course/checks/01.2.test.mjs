// Checks for task 01.2 "Manual runs with inputs".
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jobs, steps, triggers } from '../lib/workflows.mjs';
import { includes, loadWorkflow } from './helpers.mjs';

const FILE = '.github/workflows/m01-manual.yml';
const inputs = () => triggers(loadWorkflow(FILE)).workflow_dispatch?.inputs ?? {};

test('is started by hand only', () => {
	const on = triggers(loadWorkflow(FILE));
	assert.deepEqual(Object.keys(on), ['workflow_dispatch'], 'the only trigger should be `workflow_dispatch`');
});

test('input "environment" is a choice of staging or production, defaulting to staging', () => {
	const i = inputs().environment;
	assert.ok(i, 'add an `environment` input');
	assert.equal(i.type, 'choice', '`environment` should have `type: choice`');
	assert.ok(includes(i.options, 'staging') && includes(i.options, 'production'), 'options: staging, production');
	assert.equal(i.default, 'staging', '`environment` should have `default: staging`');
});

test('input "dry_run" is a boolean that defaults to true', () => {
	const i = inputs().dry_run;
	assert.ok(i, 'add a `dry_run` input');
	assert.equal(i.type, 'boolean', '`dry_run` should have `type: boolean`');
	assert.equal(i.default, true, 'default should be the boolean `true`');
});

test('input "reason" is a required string', () => {
	const i = inputs().reason;
	assert.ok(i, 'add a `reason` input');
	assert.equal(i.type, 'string', '`reason` should have `type: string`');
	assert.equal(i.required, true, '`reason` should have `required: true`');
});

test('run-name shows the chosen environment', () => {
	assert.match(String(loadWorkflow(FILE)['run-name'] ?? ''), /inputs\.environment/, 'use `inputs.environment` in `run-name`');
});

test('a "deploy" job with a short timeout', () => {
	const job = jobs(loadWorkflow(FILE)).find((j) => j.id === 'deploy');
	assert.ok(job, 'add a job with the id `deploy`');
	const t = job['timeout-minutes'];
	assert.ok(Number.isInteger(t) && t >= 1 && t <= 10, '`timeout-minutes` should be between 1 and 10');
});

test('inputs reach scripts through env, never pasted into `run`', () => {
	const job = jobs(loadWorkflow(FILE)).find((j) => j.id === 'deploy');
	for (const s of steps(job)) {
		if (typeof s.run === 'string') {
			assert.doesNotMatch(s.run, /\$\{\{\s*(github\.event\.)?inputs\./, 'do not write `${{ inputs.* }}` inside `run`; map it to `env` first');
		}
	}
	const envText = JSON.stringify([job.env, ...steps(job).map((s) => s.env)]);
	assert.match(envText, /inputs\.reason/, 'pass `inputs.reason` to a step through `env`');
});
