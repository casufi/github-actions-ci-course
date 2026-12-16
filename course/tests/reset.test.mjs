import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadCourse, parsePrTitle } from '../lib/course.mjs';
import { checkIntegrity } from '../lib/integrity.mjs';
import { renderProgress } from '../lib/progress.mjs';
import { checkResetFiles, checkResetResult, createLedger, inResetScope, planReset, resetModules } from '../lib/reset.mjs';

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
});

test('planReset restores changed files and deletes files the learner created', () => {
  const main = { [`${P3}/slug.mjs`]: 'a', [`${P3}/slug.test.mjs`]: 'b', 'README.md': 'r' };
  const results = { [`${P3}/slug.mjs`]: 'CHANGED', [`${P3}/slug.test.mjs`]: 'b', '.github/workflows/m03-token.yml': 'w', 'README.md': 'r2' };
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
  const problems = checkResetResult(course, ['03'], main, { [`${P3}/slug.mjs`]: 'x', '.github/workflows/m03-a.yml': 'w' }, { '03': 6 });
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
    { module: '03', attempt: 1, tasks: { '03.1': { pr: 14, date: '2026-12-20' } }, quiz: null, endedBy: { pr: 20, date: '2026-12-21' } },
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
