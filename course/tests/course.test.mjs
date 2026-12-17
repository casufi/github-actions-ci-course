import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allTasks, loadCourse, parsePrTitle, prTasks } from '../lib/course.mjs';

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

test('one PR can be for several tasks of a module, or for the whole module', () => {
  assert.deepEqual(parsePrTitle('[01.1, 01.3] Hello and pipeline', course), { kind: 'task', task: '01.1', tasks: ['01.1', '01.3'], module: '01' });
  assert.deepEqual(parsePrTitle('[01.2,01.1] Two', course).tasks, ['01.2', '01.1']);
  const whole = parsePrTitle('[01] Module 01', course);
  assert.deepEqual(whole, { kind: 'task', task: '01.1', tasks: ['01.1', '01.2', '01.3'], module: '01' });
  assert.deepEqual(prTasks(whole), ['01.1', '01.2', '01.3']);
  assert.deepEqual(prTasks(parsePrTitle('[01.2] One', course)), ['01.2']);
  assert.deepEqual(prTasks(parsePrTitle('[course] Sync', course)), []);

  assert.match(parsePrTitle('[01.1, 02.1] Mixed', course).reason, /mixes modules/);
  assert.match(parsePrTitle('[01.1, 01.1] Twice', course).reason, /listed twice/);
  assert.match(parsePrTitle('[01.1, 01.9] Unknown', course).reason, /Unknown task "01\.9"/);
  assert.match(parsePrTitle('[42] Unknown', course).reason, /Unknown module "42"/);
});

test('a module PR leaves out retired tasks, and a list with a retired task is refused', () => {
  const c = structuredClone(course);
  c.modules[0].tasks[1].status = 'retired';
  assert.deepEqual(parsePrTitle('[01] Module', c).tasks, ['01.1', '01.3']);
  const listed = parsePrTitle('[01.1, 01.2] Old', c);
  assert.equal(listed.retired, true);
  assert.equal(listed.task, '01.2');
  c.modules[0].status = 'retired';
  assert.match(parsePrTitle('[01] Module', c).reason, /Module 01 is retired/);
});
