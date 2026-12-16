import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allTasks, loadCourse } from '../lib/course.mjs';
import { computeProgress, renderProgress } from '../lib/progress.mjs';

const course = loadCourse();
const done = (ids) => Object.fromEntries(ids.map((id) => [id, { date: '2026-12-13', pr: 1 }]));
const moduleTasks = (...mods) => allTasks(course).filter((t) => mods.includes(t.module)).map((t) => t.id);

test('course totals match the plan', () => {
  const p = computeProgress(course);
  assert.equal(p.maxTaskPoints, 625);
  assert.equal(p.maxQuizPoints, 64);
});

test('a fresh learner is a Beginner and sees Junior requirements', () => {
  const p = computeProgress(course);
  assert.equal(p.current.id, 'beginner');
  assert.equal(p.next.level.id, 'junior');
  assert.ok(p.next.items.every((i) => !i.met));
});

test('modules 1-2 make a Junior; quiz scores are bonus points', () => {
  const p = computeProgress(course, done(moduleTasks('01', '02')), { '01': 6, '02': 5 });
  assert.equal(p.points, 90 + 11);
  assert.equal(p.current.id, 'junior');
  assert.equal(p.next.level.id, 'middle');
});

test('no level needs a quiz: every level is reachable by tasks alone', () => {
  assert.equal(computeProgress(course, done(moduleTasks('01', '02'))).current.id, 'junior');
  assert.equal(computeProgress(course, done(allTasks(course).map((t) => t.id))).current.id, 'strong-middle');
});

test('everything done is Strong Middle with no next level', () => {
  const quiz = Object.fromEntries(course.modules.map((m) => [m.id, 8]));
  const p = computeProgress(course, done(allTasks(course).map((t) => t.id)), quiz);
  assert.equal(p.current.id, 'strong-middle');
  assert.equal(p.next, null);
});

test('renderProgress lists every task and the next level', () => {
  const md = renderProgress(course, done(['01.1']), { '01': null });
  assert.match(md, /\| 01\.1 \| Hello, CI \|.*✅ Done \| 2026-12-13 \| #1 \|/);
  assert.match(md, /\| 08\.4 \|.*⬜ To do/);
  assert.match(md, /## Next level: Junior/);
  assert.match(md, /\*\*Points:\*\* 10 /);
  assert.match(md, /## Quizzes/);
});

test('renderProgress shows tasks waiting for post-merge proof', () => {
  const md = renderProgress(course, {}, {}, { pending: { '06.4': { pr: 9, date: '2026-12-14', reason: 'no bot commit yet' } } });
  assert.match(md, /\| 06\.4 \|.*⏳ Merged, waiting: no bot commit yet \| 2026-12-14 \| #9 \|/);
});
