import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { loadCourse } from '../lib/course.mjs';
import {
  checkSubmission,
  compareBanks,
  loadBank,
  optionKey,
  scoreAnswers,
  scoreQuestion,
  selectQuestions,
  validateBank,
} from '../lib/quiz.mjs';

const course = loadCourse();
const MAX = 8;

// A small bank built in the test, so the scoring rules are visible here.
const q = (id, options, correct) => ({ id, text: id, explain: 'x', section: '#s', options, correct: correct.map((o) => optionKey(id, o)) });
const bank = {
  module: '99',
  pick: 2,
  questions: [q('99-a', ['A', 'B', 'C', 'D'], ['A']), q('99-b', ['A', 'B', 'C', 'D'], ['A', 'B', 'C']), q('99-c', ['A', 'B', 'C'], ['C'])],
};

// GitHub's heading anchors, close enough for the course's headings.
const anchor = (h) =>
  h.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');

test('every module has a valid bank whose sections are headings of its README', () => {
  for (const m of course.modules) {
    const b = loadBank(m.id);
    assert.ok(b, `course/quiz/${m.id}.json is missing`);
    assert.deepEqual(validateBank(b, m.id), []);
    const readme = readFileSync(new URL(`../../modules/${m.slug}/README.md`, import.meta.url), 'utf8');
    const anchors = new Set(readme.split('\n').filter((l) => /^#{2,4} /.test(l)).map((l) => `#${anchor(l.replace(/^#+ /, ''))}`));
    for (const question of b.questions) assert.ok(anchors.has(question.section), `${question.id}: ${question.section} is not a heading`);
  }
});

test('validateBank catches broken questions', () => {
  const bad = structuredClone(bank);
  bad.questions[0].correct = [optionKey('99-a', 'Z')];
  bad.questions[1].correct = ['A', 'B', 'C', 'D'].map((o) => optionKey('99-b', o));
  bad.questions[2].options = ['A', 'C'];
  bad.questions.push(q('98-x', ['A', 'B', 'C'], ['A']));
  bad.pick = 9;
  const errors = validateBank(bad, '99').join('\n');
  assert.match(errors, /99-a: a "correct" key matches no option/);
  assert.match(errors, /99-b: not every option can be correct/);
  assert.match(errors, /99-c: needs 3 to 6 options/);
  assert.match(errors, /98-x: id must start with "99-"/);
  assert.match(errors, /"pick" must be between/);
});

test('selectQuestions is deterministic, picks `pick` and skips retired questions', () => {
  const real = loadBank('01');
  const one = selectQuestions(real, 'seed-1');
  assert.equal(one.length, real.pick);
  assert.deepEqual(selectQuestions(real, 'seed-1'), one);
  assert.notDeepEqual(selectQuestions(real, 'seed-2').map((x) => x.id), one.map((x) => x.id));
  for (const x of one) assert.deepEqual([...x.options].sort(), [...real.questions.find((r) => r.id === x.id).options].sort());

  const retired = structuredClone(bank);
  retired.questions[0].status = 'retired';
  for (const seed of ['a', 'b', 'c', 'd']) assert.ok(!selectQuestions(retired, seed).some((x) => x.id === '99-a'));
});

test('scoring: +1 per correct pick, -1 per wrong pick, never below 0', () => {
  const [a, b] = bank.questions;
  assert.deepEqual(scoreQuestion(a, ['A']), { got: 1, max: 1 });
  assert.deepEqual(scoreQuestion(a, ['A', 'B']), { got: 0, max: 1 });
  assert.deepEqual(scoreQuestion(a, ['B', 'C']), { got: 0, max: 1 });
  assert.deepEqual(scoreQuestion(b, ['A', 'B']), { got: 2, max: 3 });
  assert.deepEqual(scoreQuestion(b, ['A', 'B', 'C', 'D']), { got: 2, max: 3 });
  assert.deepEqual(scoreQuestion(b, []), { got: 0, max: 3 });
  // Module score: round(8 * got / max). Here 1 + 2 of 4.
  assert.equal(scoreAnswers(bank, { '99-a': ['A'], '99-b': ['A', 'B'] }, MAX).score, 6);
  assert.equal(scoreAnswers(bank, { '99-a': ['A'], '99-b': ['A', 'B', 'C'] }, MAX).score, 8);
  assert.equal(scoreAnswers(bank, {}, MAX).score, 0);
});

test('checkSubmission accepts a real attempt and rejects tampering', () => {
  const real = loadBank('02');
  const seed = 'abc123';
  const answers = Object.fromEntries(selectQuestions(real, seed).map((x) => [x.id, [x.options[0]]]));
  const good = { module: '02', seed, answers };
  assert.deepEqual(checkSubmission(real, good, '02'), []);

  const [first, second] = Object.keys(answers);
  const swapped = { ...good, answers: { ...answers } };
  delete swapped.answers[first];
  swapped.answers[real.questions.find((x) => !(x.id in answers)).id] = [];
  assert.match(checkSubmission(real, swapped, '02').join('\n'), /not for the questions of seed/);

  const invented = { ...good, answers: { ...answers, [second]: ['Something else'] } };
  assert.match(checkSubmission(real, invented, '02').join('\n'), /has no option "Something else"/);
  const twice = { ...good, answers: { ...answers, [second]: [answers[second][0], answers[second][0]] } };
  assert.match(checkSubmission(real, twice, '02').join('\n'), /lists an option twice/);
  assert.match(checkSubmission(real, { ...good, module: '03' }, '02').join('\n'), /"module" must be "02"/);
  assert.match(checkSubmission(real, [], '02').join('\n'), /must contain a JSON object/);
});

test('compareBanks: ids, options and keys are permanent; text may change', () => {
  const head = structuredClone(bank);
  head.questions[0].text = 'Better wording';
  head.questions[0].explain = 'Better explanation';
  head.questions.push(q('99-d', ['A', 'B', 'C'], ['B']));
  assert.deepEqual(compareBanks(bank, head, '99'), []);

  const removed = structuredClone(bank);
  removed.questions.pop();
  assert.match(compareBanks(bank, removed, '99').join(), /99-c was removed/);

  const changed = structuredClone(bank);
  changed.questions[0].options[3] = 'E';
  changed.questions[1].correct = [optionKey('99-b', 'A')];
  const errors = compareBanks(bank, changed, '99').join('\n');
  assert.match(errors, /99-a: its options changed/);
  assert.match(errors, /99-b: its correct answers changed/);

  const retired = structuredClone(bank);
  retired.questions[0].status = 'retired';
  assert.deepEqual(compareBanks(bank, retired, '99'), []);
  assert.match(compareBanks(retired, bank, '99').join(), /retired and is active again/);
});
