import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkWithWait, triggeringPr, waitBudget } from '../lib/postmerge.mjs';

const eventFile = (event) => {
	const file = join(mkdtempSync(join(tmpdir(), 'event-')), 'event.json');
	writeFileSync(file, JSON.stringify(event));
	return file;
};

test('triggeringPr is the merged PR of a pull_request event', () => {
	assert.equal(triggeringPr(eventFile({ pull_request: { number: 7, merged: true } })), 7);
	assert.equal(triggeringPr(eventFile({ pull_request: { number: 7, merged: false } })), null);
	assert.equal(triggeringPr(eventFile({ release: { tag_name: 'v1.0.0' } })), null);
	assert.equal(triggeringPr(undefined), null);
	assert.equal(triggeringPr('/no/such/file.json'), null);
});

test('checkWithWait retries until the check passes', async () => {
	let calls = 0;
	const sleeps = [];
	const result = await checkWithWait(async () => ({ ok: ++calls === 3 }), {
		waitMs: 100,
		intervalMs: 20,
		sleep: async (ms) => sleeps.push(ms),
	});
	assert.deepEqual(result, { ok: true });
	assert.equal(calls, 3);
	assert.deepEqual(sleeps, [20, 20]);
});

test('checkWithWait gives up after waitMs and returns the last reason', async () => {
	let calls = 0;
	const result = await checkWithWait(async () => ({ ok: false, reason: `try ${++calls}` }), {
		waitMs: 60,
		intervalMs: 20,
		sleep: async () => {},
	});
	assert.deepEqual(result, { ok: false, reason: 'try 4' });
});

test('checkWithWait without waitMs checks once', async () => {
	let calls = 0;
	await checkWithWait(async () => ({ ok: false, calls: ++calls }));
	assert.equal(calls, 1);
});

test('waitBudget: only the triggering PR waits, and only for checks that allow it', () => {
	const base = { prNumber: 7, trigger: 7, deadline: 1_000, now: 400 };
	assert.equal(waitBudget(base), 600);
	assert.equal(waitBudget({ ...base, prNumber: 6 }), 0);
	assert.equal(waitBudget({ ...base, trigger: null }), 0);
	assert.equal(waitBudget({ ...base, waitAfterMerge: false }), 0);
});

test('waitBudget: tasks of one PR share the deadline', () => {
	assert.equal(waitBudget({ prNumber: 7, trigger: 7, deadline: 1_000, now: 1_000 }), 0);
	assert.equal(waitBudget({ prNumber: 7, trigger: 7, deadline: 1_000, now: 1_500 }), 0);
});

test('the release task (08.4) does not wait after the merge', async () => {
	const { waitAfterMerge } = await import('../checks/08.4.post.mjs');
	assert.equal(waitAfterMerge, false);
});
