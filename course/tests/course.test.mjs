import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allTasks, loadCourse, parsePrTitle } from '../lib/course.mjs';

const course = loadCourse();

test('task ids are unique and match their module', () => {
  const ids = allTasks(course).map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const t of allTasks(course)) assert.ok(t.id.startsWith(`${t.module}.`), t.id);
});

test('every module has 2 to 4 tasks', () => {
  for (const m of course.modules) assert.ok(m.tasks.length >= 2 && m.tasks.length <= 4, m.id);
});

test('parsePrTitle recognises tasks, self-tests and course PRs', () => {
  assert.deepEqual(parsePrTitle('[01.2] Add manual workflow', course), { kind: 'task', task: '01.2', module: '01' });
  assert.deepEqual(parsePrTitle('[01.quiz] Self-test', course), { kind: 'quiz', module: '01' });
  assert.deepEqual(parsePrTitle('[course] Sync', course), { kind: 'course' });
  assert.deepEqual(parsePrTitle('[deps]: Bump actions/checkout from 7.0.1 to 7.1.0', course), { kind: 'deps', module: '08' });
});

test('parsePrTitle rejects bad titles', () => {
  for (const title of ['Add workflow', '[01.9] Nope', '[99.quiz] Nope', '[01.1]', '', undefined]) {
    assert.equal(parsePrTitle(title, course).kind, 'invalid', String(title));
  }
});
