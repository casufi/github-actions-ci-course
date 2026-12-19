import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadCourse, parsePrTitle } from '../lib/course.mjs';
import { checkIntegrity } from '../lib/integrity.mjs';
import { renderProgress } from '../lib/progress.mjs';
import {
	checkResetFiles,
	checkResetResult,
	createLedger,
	inResetScope,
	ledgerAction,
	planReset,
	resetModules,
	scoreModules,
} from '../lib/reset.mjs';

const course = loadCourse();
const P3 = 'modules/03-permissions-and-security/playground';

test('parsePrTitle recognises [NN.reset] and [all.reset]', () => {
	assert.deepEqual(parsePrTitle('[03.reset] Redo module 03', course), { kind: 'reset', module: '03' });
	assert.deepEqual(parsePrTitle('[ALL.reset] Start over', course), { kind: 'reset', module: 'all' });
	assert.equal(parsePrTitle('[99.reset] Nope', course).kind, 'invalid');
	assert.deepEqual(resetModules(course, 'all'), ['01', '02', '03', '04', '05', '06', '07', '08']);
});

test('reset scope: playground, mNN workflows and the extra paths in course.json', () => {
	assert.ok(inResetScope(course, '03', `${P3}/slug.mjs`));
	assert.ok(inResetScope(course, '03', '.github/workflows/m03-token.yml'));
	assert.ok(!inResetScope(course, '03', '.github/workflows/m04-node.yml'));
	assert.ok(!inResetScope(course, '03', 'modules/03-permissions-and-security/README.md'));
	assert.ok(!inResetScope(course, '03', '.github/workflows/course-check.yml'));
	assert.ok(inResetScope(course, '07', '.github/actions/setup/action.yml'));
	assert.ok(inResetScope(course, '07', '.github/workflows/actions.lock'));
	assert.ok(!inResetScope(course, '07', '.github/actions-other/x.yml'));
	assert.ok(inResetScope(course, '08', '.github/pull_request_template.md'));
	assert.ok(!inResetScope(course, '08', 'modules/08-capstone-changelog/playground/README.md'));
	assert.ok(inResetScope(course, '01', 'modules/01-workflow-basics/playground/NOTES.md'));
});

test('planReset restores changed files and deletes files the learner created', () => {
	const main = { [`${P3}/slug.mjs`]: 'a', [`${P3}/slug.test.mjs`]: 'b', 'README.md': 'r' };
	const results = {
		[`${P3}/slug.mjs`]: 'CHANGED',
		[`${P3}/slug.test.mjs`]: 'b',
		'.github/workflows/m03-token.yml': 'w',
		'README.md': 'r2',
	};
	assert.deepEqual(planReset(course, ['03'], main, results), {
		restore: [`${P3}/slug.mjs`],
		remove: ['.github/workflows/m03-token.yml'],
	});
});

test('course-check: a reset PR may only touch the module and the self-test file', () => {
	assert.deepEqual(checkIntegrity({ kind: 'reset' }, ['course/course.json']), []);
	assert.deepEqual(checkResetFiles(course, ['03'], [`${P3}/slug.mjs`, 'progress/selftests.json']), []);
	assert.equal(checkResetFiles(course, ['03'], ['.github/workflows/m04-node.yml', 'README.md']).length, 2);
});

test('course-check: after the reset the module matches main and its self-test is cleared', () => {
	const main = { [`${P3}/slug.mjs`]: 'a' };
	assert.deepEqual(checkResetResult(course, ['03'], main, { [`${P3}/slug.mjs`]: 'a' }, { '03': null }), []);
	const problems = checkResetResult(
		course,
		['03'],
		main,
		{ [`${P3}/slug.mjs`]: 'x', '.github/workflows/m03-a.yml': 'w' },
		{ '03': 6 },
	);
	assert.equal(problems.length, 3);
});

test('the ledger: a reset sends the module back to To do and the next PR counts again', () => {
	const l = createLedger(course);
	l.complete('03.1', { pr: 14, date: '2026-12-20' });
	l.complete('04.1', { pr: 15, date: '2026-12-20' });
	l.pend('03.4', { pr: 16, date: '2026-12-20', reason: 'x' });
	l.reset(['03'], { pr: 20, date: '2026-12-21' });
	assert.ok(!l.isDone('03.1'));
	assert.ok(l.isDone('04.1'));
	assert.deepEqual(l.pending, {});
	assert.deepEqual(l.history, [
		{
			module: '03',
			attempt: 1,
			tasks: { '03.1': { pr: 14, date: '2026-12-20' } },
			quiz: null,
			endedBy: { pr: 20, date: '2026-12-21' },
		},
	]);
	l.complete('03.1', { pr: 41, date: '2026-12-22' });
	assert.equal(l.completed['03.1'].pr, 41);
	l.reset(['03'], { pr: 50, date: '2026-12-23' });
	assert.equal(l.attempts['03'], 3);
});

test('the ledger keeps the best quiz of the current attempt; a reset clears it', () => {
	const l = createLedger(course);
	l.quiz('03', 5, { pr: 30, date: '2026-12-20' });
	l.quiz('03', 7, { pr: 31, date: '2026-12-20' });
	l.quiz('03', 6, { pr: 32, date: '2026-12-20' });
	assert.deepEqual(l.quizzes['03'], { score: 7, pr: 31, date: '2026-12-20' });
	l.reset(['03'], { pr: 40, date: '2026-12-21' });
	assert.equal(l.quizzes['03'], undefined);
	assert.equal(l.history[0].quiz, 7);
	l.quiz('03', 4, { pr: 41, date: '2026-12-22' });
	assert.equal(l.quizzes['03'].score, 4);
});

test('PROGRESS.md lists earlier attempts under Redone modules', () => {
	const l = createLedger(course);
	l.complete('03.1', { pr: 14, date: '2026-12-20' });
	l.reset(['03'], { pr: 20, date: '2026-12-21' });
	l.complete('03.1', { pr: 41, date: '2026-12-22' });
	const md = renderProgress(course, l.completed, {}, { history: l.history, attempts: l.attempts });
	assert.match(md, /\| 03\.1 \|.*✅ Done \| 2026-12-22 \| #41 \|/);
	assert.match(md, /## Redone modules/);
	assert.match(md, /- Module 03, attempt 1: 03\.1 #14\. Reset by #20 on 2026-12-21\./);
	assert.match(md, /Now on module 03: attempt 2\./);
	assert.doesNotMatch(renderProgress(course, {}), /Redone modules/);
});

// Module 02 retired without a replacement: its tasks become orphans that keep their points.
function withRetiredModule() {
	const c = structuredClone(course);
	c.modules.find((m) => m.id === '02').status = 'retired';
	return c;
}

test('quiz PRs of a retired module still count; new ones are refused by course-check', () => {
	const c = withRetiredModule();
	const parsed = parsePrTitle('[02.quiz] Quiz', c);
	assert.equal(parsed.retired, true);
	assert.equal(ledgerAction(parsed), 'quiz');
	assert.equal(ledgerAction(parsePrTitle('[02.1] Old task', c)), 'task');
	assert.equal(ledgerAction(parsePrTitle('[course] Sync', c)), null);
	const md = renderProgress(c, {}, { '02': 6 }, { quizInfo: { '02': { score: 6, pr: 9 } } });
	assert.match(md, /\| 02 \|.*\| 6\/8 \| #9 \|/);
});

test('[all.reset] also clears retired modules, and leaves no history line for empty ones', () => {
	const c = withRetiredModule();
	assert.ok(!resetModules(c, 'all').includes('02'));
	assert.deepEqual(scoreModules(c, 'all'), ['01', '02', '03', '04', '05', '06', '07', '08']);
	assert.deepEqual(scoreModules(c, '03'), ['03']);

	const l = createLedger(c);
	l.complete('02.1', { pr: 5, date: '2026-12-10' });
	l.quiz('02', 6, { pr: 9, date: '2026-12-11' });
	l.complete('03.1', { pr: 14, date: '2026-12-20' });
	l.reset(scoreModules(c, 'all'), { pr: 30, date: '2026-12-21' });
	assert.deepEqual(l.completed, {});
	assert.deepEqual(l.quizzes, {});
	assert.deepEqual(
		l.history.find((h) => h.module === '02'),
		{
			module: '02',
			attempt: 1,
			tasks: { '02.1': { pr: 5, date: '2026-12-10' } },
			quiz: 6,
			endedBy: { pr: 30, date: '2026-12-21' },
		},
	);
	const l2 = createLedger(c);
	l2.reset(scoreModules(c, 'all'), { pr: 31, date: '2026-12-21' });
	assert.ok(!l2.history.some((h) => h.module === '02'));

	assert.match(checkResetResult(c, ['03'], {}, {}, { '02': 5 }, ['02', '03']).join(), /set module 02 to null/);
});
