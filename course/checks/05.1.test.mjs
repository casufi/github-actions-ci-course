// Checks for task 05.1 "Read the event payload".
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { jobs, steps, triggers } from '../lib/workflows.mjs';
import { assertWorkflowSucceeded, includes, loadWorkflow, runtime } from './helpers.mjs';

const PG = path.resolve('modules/05-reading-pr-data/playground');
const SCRIPT = path.join(PG, 'scripts/pr-info.mjs');
const FILE = '.github/workflows/m05-payload.yml';
const fixture = (name) => JSON.parse(readFileSync(path.join(PG, 'fixtures', name), 'utf8'));

function run(payload) {
	const dir = mkdtempSync(path.join(tmpdir(), 'payload-'));
	const env = { PATH: process.env.PATH, GITHUB_OUTPUT: path.join(dir, 'out'), GITHUB_STEP_SUMMARY: path.join(dir, 'sum') };
	writeFileSync(env.GITHUB_OUTPUT, '');
	writeFileSync(env.GITHUB_STEP_SUMMARY, '');
	if (payload !== undefined) {
		env.GITHUB_EVENT_PATH = path.join(dir, 'event.json');
		writeFileSync(env.GITHUB_EVENT_PATH, JSON.stringify(payload));
	}
	const r = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8', env });
	return { ...r, output: readFileSync(env.GITHUB_OUTPUT, 'utf8'), summary: readFileSync(env.GITHUB_STEP_SUMMARY, 'utf8') };
}

const out = (r, key) => new RegExp(`^${key}=(.*)$`, 'm').exec(r.output)?.[1];

test('the script exists', () => {
	assert.ok(existsSync(SCRIPT), 'create modules/05-reading-pr-data/playground/scripts/pr-info.mjs');
});

test('reads a pull_request payload from GITHUB_EVENT_PATH', () => {
	const r = run(fixture('pull_request.opened.json'));
	assert.equal(r.status, 0, `exit code ${r.status}: ${r.stderr}`);
	assert.equal(out(r, 'number'), '42', 'output number=42');
	assert.equal(out(r, 'is_draft'), 'false', 'output is_draft=false');
	assert.equal(out(r, 'author'), 'octocat', 'output author=octocat');
	assert.deepEqual(JSON.parse(out(r, 'labels') ?? 'null'), ['ci', 'enhancement'], 'output labels as a one-line JSON array of names');
	assert.match(r.summary, /Add the release workflow/, 'append the title to `$GITHUB_STEP_SUMMARY` (the job summary)');
});

test('drafts and PRs without labels', () => {
	const p = fixture('pull_request.opened.json');
	p.pull_request.draft = true;
	p.pull_request.labels = [];
	const r = run(p);
	assert.equal(out(r, 'is_draft'), 'true', 'output is_draft=true for a draft');
	assert.deepEqual(JSON.parse(out(r, 'labels') ?? 'null'), [], 'output labels=[] when the PR has no labels');
});

test('a push payload is a usage error (exit 2)', () => {
	const r = run(fixture('push.json'));
	assert.equal(r.status, 2, `expected exit code 2, got ${r.status}`);
	assert.ok(r.stderr.trim(), 'explain on stderr');
});

test('no GITHUB_EVENT_PATH is a usage error (exit 2)', () => {
	const r = run(undefined);
	assert.equal(r.status, 2, `expected exit code 2, got ${r.status}`);
});

test('m05-payload.yml uses the outputs in conditions', () => {
	const doc = loadWorkflow(FILE);
	const on = triggers(doc).pull_request;
	assert.ok(on, 'trigger on pull_request');
	assert.ok(includes(on.types, 'labeled'), 'also run when a label is added (`labeled`)');
	const all = jobs(doc).flatMap(steps);
	const info = all.find((s) => /pr-info\.mjs/.test(String(s.run ?? '')));
	assert.ok(info?.id, 'the step that runs pr-info.mjs needs an `id`');
	assert.ok(
		all.some((s) => new RegExp(`contains\\(\\s*fromJSON\\(\\s*steps\\.${info.id}\\.outputs\\.labels\\s*\\)`).test(String(s.if ?? ''))),
		`a step with \`if: contains(fromJSON(steps.${info.id}.outputs.labels), '<label>')\``,
	);
});

test('the workflow ran and passed on this PR', runtime, async () => {
	await assertWorkflowSucceeded(FILE, 'Check the Actions tab.');
});
