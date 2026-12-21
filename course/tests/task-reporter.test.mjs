// The course-check reporter: annotations per failed check, and a summary with the task's link.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { headingAnchor, summaryMarkdown, taskLink } from '../lib/task-reporter.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const REPORTER = path.join(ROOT, 'course/lib/task-reporter.mjs');

test('headingAnchor matches GitHub anchors of task headings', () => {
	assert.equal(
		headingAnchor('02.2 ⭐⭐ Outputs between steps and jobs (20 points)'),
		'022--outputs-between-steps-and-jobs-20-points',
	);
	assert.equal(headingAnchor('8. Reading logs and debugging'), '8-reading-logs-and-debugging');
});

test('taskLink points at the task heading, on GitHub when the run says where', () => {
	assert.equal(
		taskLink('02.2', { root: ROOT, env: {} }),
		'modules/02-contexts-and-expressions/README.md#022--outputs-between-steps-and-jobs-20-points',
	);
	const env = { GITHUB_SERVER_URL: 'https://github.com', GITHUB_REPOSITORY: 'o/r', HEAD_SHA: 'abc' };
	assert.match(
		taskLink('01.1', { root: ROOT, env }),
		/^https:\/\/github\.com\/o\/r\/blob\/abc\/modules\/01-workflow-basics\/README\.md#011-/,
	);
	assert.equal(taskLink('99.1', { root: ROOT, env: {} }), null);
});

test('summaryMarkdown lists failed checks under the task, details folded', () => {
	const md = summaryMarkdown('02.2', {
		passed: 3,
		failures: [{ name: 'job "report"', message: 'append to `$GITHUB_STEP_SUMMARY`\n<out>' }],
		link: 'L',
	});
	assert.match(md, /^- ❌ 02\.2: 1 of 4 checks failed \(\[task text\]\(L\)\)$/m);
	assert.match(
		md,
		/^ {2}- \*\*job "report"\*\*: append to `\$GITHUB_STEP_SUMMARY` <details>.*&lt;out&gt;.*<\/details>$/m,
	);
	assert.equal(summaryMarkdown('01.1', { passed: 2, failures: [], link: 'L' }), '- ✅ 01.1: 2 checks passed\n');
});

test('as a reporter: one annotation per failed check, and the summary', () => {
	const dir = mkdtempSync(path.join(tmpdir(), 'reporter-'));
	const file = path.join(dir, 'x.test.mjs');
	writeFileSync(
		file,
		[
			"import assert from 'node:assert/strict';",
			"import { test } from 'node:test';",
			"test('passes', () => {});",
			"test('writes, the summary', () => assert.match('echo', /SUMMARY/, 'append to `$GITHUB_STEP_SUMMARY`'));",
			"test('skipped', { skip: 'local' }, () => {});",
		].join('\n'),
	);
	const summary = path.join(dir, 'summary.md');
	writeFileSync(summary, '');
	const r = spawnSync(process.execPath, ['--test', `--test-reporter=${REPORTER}`, file], {
		cwd: ROOT,
		encoding: 'utf8',
		env: { PATH: process.env.PATH, TASK: '02.2', GITHUB_STEP_SUMMARY: summary },
	});
	assert.equal(r.status, 1);
	const annotations = r.stdout.split('\n').filter((l) => l.startsWith('::error'));
	assert.equal(annotations.length, 1, r.stdout);
	assert.match(
		annotations[0],
		/^::error title=Task 02\.2%3A writes%2C the summary::append to `\$GITHUB_STEP_SUMMARY`%0ATask text: modules\/02-/,
	);
	assert.match(readFileSync(summary, 'utf8'), /^- ❌ 02\.2: 1 of 2 checks failed/);
});
