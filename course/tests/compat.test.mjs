import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { changelogHasVersion, compareCourses, validateCourse } from '../lib/compat.mjs';
import { loadCourse, parsePrTitle, retiredReason } from '../lib/course.mjs';
import { computeProgress, renderProgress } from '../lib/progress.mjs';
import { loadBank } from '../lib/quiz.mjs';

const course = loadCourse();
const clone = (x) => structuredClone(x);
const done = (ids) => Object.fromEntries(ids.map((id) => [id, { date: '2026-12-13', pr: 1 }]));
const task = (c, id) => c.modules.flatMap((m) => m.tasks).find((t) => t.id === id);
// The course's own version with one part raised, so the tests keep working as it grows.
const [MAJOR, MINOR, PATCH] = course.version.split('.').map(Number);
const PATCH_UP = `${MAJOR}.${MINOR}.${PATCH + 1}`;
const MINOR_UP = `${MAJOR}.${MINOR + 1}.0`;
const MINOR_UP2 = `${MAJOR}.${MINOR + 2}.0`;
const MAJOR_UP = `${MAJOR + 1}.0.0`;

// 01.2 is retired and replaced by a new 01.4 (same module, different points).
function withReplacement() {
  const c = clone(course);
  c.version = MINOR_UP;
  task(c, '01.2').status = 'retired';
  c.modules[0].tasks.push({ id: '01.4', title: 'Manual runs, take two', difficulty: 'easy', points: 15, replaces: '01.2' });
  return c;
}

test('the course registry is valid and has a changelog entry for its version', () => {
  assert.deepEqual(validateCourse(course), []);
  assert.ok(changelogHasVersion(readFileSync('CHANGELOG.md', 'utf8'), course.version));
});

test('a retire-and-replace update is compatible', () => {
  const next = withReplacement();
  assert.deepEqual(validateCourse(next), []);
  assert.deepEqual(compareCourses(course, next).errors, []);
});

test('removing, renumbering or re-scoring a task is refused', () => {
  const removed = clone(course);
  removed.version = MINOR_UP;
  removed.modules[0].tasks.splice(1, 1, { id: '01.4', title: 'x', difficulty: 'easy', points: 10 });
  assert.match(compareCourses(course, removed).errors.join('\n'), /Task 01\.2 was removed/);

  const rescored = clone(course);
  rescored.version = PATCH_UP;
  task(rescored, '01.1').points = 20;
  assert.match(compareCourses(course, rescored).errors.join('\n'), /01\.1 points changed 10 -> 20/);
});

test('a retired task cannot come back, and a removed module is refused', () => {
  const next = withReplacement();
  const back = clone(next);
  back.version = MINOR_UP2;
  delete task(back, '01.2').status;
  assert.match(compareCourses(next, back).errors.join('\n'), /01\.2 was retired and is active again/);

  const noModule = clone(course);
  noModule.version = MINOR_UP;
  noModule.modules.pop();
  assert.match(compareCourses(course, noModule).errors.join('\n'), /Module 08 was removed/);
});

test('any change needs a higher version; a major version allows breaking changes', () => {
  const same = clone(course);
  task(same, '01.1').title = 'Hello, CI!';
  assert.match(compareCourses(course, same).errors.join('\n'), new RegExp(`version" is still ${course.version.replace(/\./g, '\\.')}`));

  const commentOnly = clone(course);
  commentOnly.$comment = 'edited';
  assert.deepEqual(compareCourses(course, commentOnly).errors, []);

  const major = clone(course);
  major.version = MAJOR_UP;
  task(major, '01.1').points = 20;
  const r = compareCourses(course, major);
  assert.deepEqual(r.errors, []);
  assert.equal(r.breaking.length, 1);
});

test('validateCourse catches bad replacements and levels that point at retired tasks', () => {
  const c = withReplacement();
  task(c, '01.4').replaces = '01.1';
  assert.match(validateCourse(c).join('\n'), /replaces 01\.1, which is not retired/);

  const lvl = clone(course);
  lvl.version = MINOR_UP;
  task(lvl, '03.2').status = 'retired';
  lvl.modules[2].tasks.push({ id: '03.5', title: 'x', difficulty: 'hard', points: 35, replaces: '03.2' });
  assert.match(validateCourse(lvl).join('\n'), /Level middle requires task 03\.2, which is unknown or retired/);
});

test('course-check refuses PRs for retired tasks, the bot still knows them', () => {
  const next = withReplacement();
  const parsed = parsePrTitle('[01.2] Manual runs', next);
  assert.deepEqual(parsed, { kind: 'task', task: '01.2', module: '01', retired: true, replacedBy: '01.4' });
  assert.match(retiredReason(parsed), /Task 01\.2 is retired.*Do 01\.4 instead\./);
  assert.deepEqual(parsePrTitle('[01.4] Manual runs', next), { kind: 'task', task: '01.4', module: '01' });
});

test('points earned on a retired task survive the update', () => {
  const next = withReplacement();
  const before = computeProgress(course, done(['01.1', '01.2', '01.3']));
  const after = computeProgress(next, done(['01.1', '01.2', '01.3']));
  assert.equal(after.taskPoints, before.taskPoints);
  // The old learner's 01.2 counts as the new 01.4, so module 01 stays complete.
  assert.equal(after.credit['01.4'].via, '01.2');
  const md = renderProgress(next, done(['01.2']));
  assert.match(md, /\| 01\.4 \|.*\| 10 \| ✅ Done as 01\.2 \(retired\) \| 2026-12-13 \| #1 \|/);
  assert.doesNotMatch(md, /\| 01\.2 \|/);
  assert.match(md, new RegExp(`\\*\\*Course version:\\*\\* ${MINOR_UP.replace(/\./g, '\\.')}`));
});

test('a new learner sees only the replacement, and doing both counts once', () => {
  const next = withReplacement();
  assert.equal(computeProgress(next).maxTaskPoints, 625 - 10 + 15);
  assert.equal(computeProgress(next, done(['01.4'])).taskPoints, 15);
  assert.equal(computeProgress(next, done(['01.2', '01.4'])).taskPoints, 15);
});

test('a retired task with no replacement keeps its points', () => {
  const c = clone(course);
  c.version = MINOR_UP;
  task(c, '01.3').status = 'retired';
  const p = computeProgress(c, done(['01.3']));
  assert.equal(p.taskPoints, 20);
  assert.match(renderProgress(c, done(['01.3'])), /\| 01\.3 \|.*✅ Done \(retired task\)/);
});

// Quiz banks as compat sees them: { "03": bank }.
const banks = () => ({ '03': loadBank('03') });

test('a change to a quiz bank alone needs a higher version', () => {
  const head = banks();
  head['03'].questions[0].explain = 'Clearer explanation.';
  const same = compareCourses(course, clone(course), { baseBanks: banks(), headBanks: head });
  assert.match(same.errors.join('\n'), /Quiz bank 03 changed but "version" is still/);

  const patch = clone(course);
  patch.version = PATCH_UP;
  assert.deepEqual(compareCourses(course, patch, { baseBanks: banks(), headBanks: head }).errors, []);
  assert.deepEqual(compareCourses(course, clone(course), { baseBanks: banks(), headBanks: banks() }).errors, []);
});

test('additions and retirements need a minor version, not a patch', () => {
  const added = withReplacement();
  added.version = PATCH_UP;
  assert.match(compareCourses(course, added).errors.join('\n'), /task 01\.2 was retired, task 01\.4 was added\. Raise the minor version/);
  assert.deepEqual(compareCourses(course, withReplacement()).errors, []);

  const head = banks();
  head['03'].questions.push({ ...head['03'].questions[0], id: '03-new-question' });
  head['03'].questions[1].status = 'retired';
  const patch = clone(course);
  patch.version = PATCH_UP;
  const errors = compareCourses(course, patch, { baseBanks: banks(), headBanks: head }).errors.join('\n');
  assert.match(errors, /quiz question 03-new-question was added/);
  assert.match(errors, /quiz question 03-\S+ was retired/);
  const minor = clone(course);
  minor.version = MINOR_UP;
  assert.deepEqual(compareCourses(course, minor, { baseBanks: banks(), headBanks: head }).errors, []);
});

test('a major version allows a breaking quiz change even when course.json breaks nothing', () => {
  const head = banks();
  head['03'].questions[0].options = [...head['03'].questions[0].options.slice(0, -1), 'A new option'];
  const minor = clone(course);
  minor.version = MINOR_UP;
  assert.match(compareCourses(course, minor, { baseBanks: banks(), headBanks: head }).errors.join('\n'), /its options changed/);

  const major = clone(course);
  major.version = MAJOR_UP;
  const r = compareCourses(course, major, { baseBanks: banks(), headBanks: head });
  assert.deepEqual(r.errors, []);
  assert.equal(r.majorBump, true);
  assert.match(r.breaking.join('\n'), /its options changed/);
});
