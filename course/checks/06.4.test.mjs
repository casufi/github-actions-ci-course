// Checks for task 06.4 "A bot that pushes to a protected branch". The behaviour is proven after
// the merge: see 06.4.post.mjs, which the progress bot runs.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jobs, runScripts, steps, triggers } from '../lib/workflows.mjs';
import { includes, loadWorkflow } from './helpers.mjs';

const FILE = '.github/workflows/m06-merged.yml';
const job = () => jobs(loadWorkflow(FILE)).find((j) => j.id === 'record');

test('runs after a PR is merged into results', () => {
	const doc = loadWorkflow(FILE);
	const on = triggers(doc).pull_request;
	assert.ok(on && includes(on.types, 'closed') && includes(on.branches, 'results'), '`pull_request` with `types: [closed]` for `results`');
	assert.ok(job(), 'add a job with the id `record`');
	assert.match(String(job().if ?? ''), /pull_request\.merged\s*==\s*true|pull_request\.merged\b/, 'run only for merged PRs, not for closed ones');
});

test('queues instead of cancelling', () => {
	const doc = loadWorkflow(FILE);
	const c = job().concurrency ?? doc.concurrency;
	assert.ok(c && typeof c === 'object' && c.group, 'add a `concurrency` group');
	assert.doesNotMatch(String(c.group), /github\.(event\.pull_request\.number|head_ref|ref)/, 'one group for all runs (a fixed name), so merges are processed one at a time');
	assert.equal(c['cancel-in-progress'], false, '`cancel-in-progress: false`: never kill a bot halfway');
});

test('pushes to the protected branch as the App, idempotently and safely', () => {
	const all = steps(job());
	const app = all.find((s) => String(s.uses ?? '').startsWith('actions/create-github-app-token@'));
	assert.ok(app?.id, 'create an App token (actions/create-github-app-token@v3) in a step with an `id`');
	const checkout = all.find((s) => String(s.uses ?? '').startsWith('actions/checkout@'));
	assert.match(String(checkout?.with?.ref ?? ''), /results/, 'check out `results`');
	assert.match(String(checkout?.with?.token ?? ''), new RegExp(`steps\\.${app.id}\\.outputs\\.token`), 'checkout with the App token');
	const scripts = runScripts(job());
	assert.match(scripts, /MERGED\.md/, 'append to modules/06-committing-bots/playground/MERGED.md');
	assert.match(scripts, /grep -q|grep -F|includes\(/, 'skip if the PR is already recorded (idempotent)');
	assert.match(scripts, /push-with-retry\.mjs/, 'push with your 06.3 script');
	assert.match(scripts, /\[skip ci\]/i, 'this commit only changes a log file: add [skip ci]');
	const envs = JSON.stringify([job().env ?? {}, ...all.map((s) => s.env ?? {})]);
	assert.match(envs, /github\.event\.pull_request\.title/, 'pass the PR title through env');
	assert.equal(job().permissions?.contents === 'write', false, 'the push uses the App token, so GITHUB_TOKEN needs no write scope');
});
