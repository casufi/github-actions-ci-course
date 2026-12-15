// Module quizzes: question banks, which questions a learner gets, and the score.
// Pure functions only, apart from reading a bank file. Used by course-check, the progress
// bot, `npm run quiz` and the engine tests.
//
// A bank (course/quiz/NN.json) is part of the course. A learner's answers
// (progress/quiz/NN.json) hold the seed and the option texts they picked, never a score:
// the score is always computed here, from the bank.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const QUIZ_DIR = 'course/quiz';
export const answersFile = (module) => `progress/quiz/${module}.json`;
const BANK_DIR = fileURLToPath(new URL('../quiz/', import.meta.url));

const sha256 = (s) => createHash('sha256').update(s).digest('hex');

// The key of one correct option. Hashing keeps the answers out of plain sight; it does
// not make them secret (see the course README, "Quizzes").
export const optionKey = (questionId, optionText) => `sha256:${sha256(`${questionId}\n${optionText}`)}`;
export const isCorrect = (question, optionText) => question.correct.includes(optionKey(question.id, optionText));

export function loadBank(module, dir = BANK_DIR) {
  const file = `${dir}/${module}.json`;
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
}

export const activeQuestions = (bank) => bank.questions.filter((q) => q.status !== 'retired');

// The questions a seed picks, and the order of their options. Deterministic, so CI sees
// exactly what the learner saw: sort by a hash of seed + id, take `pick`.
export function selectQuestions(bank, seed) {
  return activeQuestions(bank)
    .map((q) => ({ q, k: sha256(`${seed}\n${q.id}`) }))
    .sort((a, b) => a.k.localeCompare(b.k))
    .slice(0, bank.pick)
    .map(({ q }) => ({
      ...q,
      options: [...q.options].sort((a, b) => sha256(`${seed}\n${q.id}\n${a}`).localeCompare(sha256(`${seed}\n${q.id}\n${b}`))),
    }));
}

export const newSeed = () => sha256(`${Date.now()}-${Math.random()}`).slice(0, 12);

// Score one question: +1 for each correct option picked, -1 for each wrong one, never
// below 0. The maximum is the number of correct options.
export function scoreQuestion(question, picked) {
  const correct = picked.filter((o) => isCorrect(question, o)).length;
  const wrong = picked.length - correct;
  return { got: Math.max(0, correct - wrong), max: question.correct.length };
}

// Score a whole submission, scaled to `maxScore` (8): round(maxScore * got / max).
export function scoreAnswers(bank, answers, maxScore) {
  const byId = new Map(bank.questions.map((q) => [q.id, q]));
  let got = 0;
  let max = 0;
  const perQuestion = {};
  for (const [id, picked] of Object.entries(answers)) {
    const q = byId.get(id);
    if (!q) continue;
    const s = scoreQuestion(q, picked);
    perQuestion[id] = s;
    got += s.got;
    max += s.max;
  }
  return { got, max, score: max ? Math.round((maxScore * got) / max) : 0, perQuestion };
}

// course-check for a [NN.quiz] PR: the answers file must be well formed and answer
// exactly the questions its seed picks from the current bank.
export function checkSubmission(bank, data, module) {
  const file = answersFile(module);
  if (!data || typeof data !== 'object' || Array.isArray(data)) return [`${file} must contain a JSON object`];
  const problems = [];
  if (data.module !== module) problems.push(`${file}: "module" must be "${module}"`);
  if (typeof data.seed !== 'string' || !data.seed) problems.push(`${file}: "seed" is missing`);
  if (!data.answers || typeof data.answers !== 'object' || Array.isArray(data.answers)) {
    problems.push(`${file}: "answers" must be an object of question id -> picked options`);
    return problems;
  }
  const byId = new Map(bank.questions.map((q) => [q.id, q]));
  for (const [id, picked] of Object.entries(data.answers)) {
    const q = byId.get(id);
    if (!q) {
      problems.push(`${file}: unknown question "${id}"`);
      continue;
    }
    if (!Array.isArray(picked) || picked.some((o) => typeof o !== 'string')) {
      problems.push(`${file}: the answer to "${id}" must be a list of option texts`);
      continue;
    }
    if (new Set(picked).size !== picked.length) problems.push(`${file}: "${id}" lists an option twice`);
    for (const o of picked) if (!q.options.includes(o)) problems.push(`${file}: "${id}" has no option "${o}"`);
  }
  if (typeof data.seed === 'string' && data.seed) {
    const expected = selectQuestions(bank, data.seed).map((q) => q.id).sort();
    const given = Object.keys(data.answers).sort();
    if (expected.join() !== given.join()) {
      problems.push(
        `${file}: these answers are not for the questions of seed "${data.seed}". If the course was updated since you took the quiz, run "npm run quiz ${module}" again.`,
      );
    }
  }
  return problems;
}

// Engine tests: a bank on its own.
export function validateBank(bank, module, maxOptions = 6) {
  const errors = [];
  const where = `course/quiz/${module}.json`;
  if (bank.module !== module) errors.push(`${where}: "module" must be "${module}"`);
  const ids = new Set();
  for (const q of bank.questions) {
    const at = `${where} ${q.id}`;
    if (ids.has(q.id)) errors.push(`${at}: id used twice`);
    ids.add(q.id);
    if (!q.id?.startsWith(`${module}-`)) errors.push(`${at}: id must start with "${module}-"`);
    if (!q.text || !q.explain || !q.section) errors.push(`${at}: needs text, explain and section`);
    if (!Array.isArray(q.options) || q.options.length < 3 || q.options.length > maxOptions) {
      errors.push(`${at}: needs 3 to ${maxOptions} options`);
      continue;
    }
    if (new Set(q.options).size !== q.options.length) errors.push(`${at}: options must be different`);
    const keys = q.options.map((o) => optionKey(q.id, o));
    if (!Array.isArray(q.correct) || !q.correct.length) errors.push(`${at}: needs at least one correct option`);
    else if (q.correct.some((k) => !keys.includes(k))) errors.push(`${at}: a "correct" key matches no option`);
    else if (q.correct.length === q.options.length) errors.push(`${at}: not every option can be correct`);
    if (q.status !== undefined && q.status !== 'retired') errors.push(`${at}: unknown status "${q.status}"`);
  }
  if (!Number.isInteger(bank.pick) || bank.pick < 1 || bank.pick > activeQuestions(bank).length) {
    errors.push(`${where}: "pick" must be between 1 and the number of active questions`);
  }
  return errors;
}

// Compatibility (docs/changing-the-course.md): earned quiz points are recomputed from the
// bank, so a published question keeps its id, options and correct keys forever.
export function compareBanks(base, head, module) {
  const errors = [];
  const now = new Map((head?.questions ?? []).map((q) => [q.id, q]));
  for (const old of base?.questions ?? []) {
    const q = now.get(old.id);
    const at = `Quiz ${module} question ${old.id}`;
    if (!q) {
      errors.push(`${at} was removed. Mark it "status": "retired" instead.`);
      continue;
    }
    if ([...q.options].sort().join('\n') !== [...old.options].sort().join('\n')) {
      errors.push(`${at}: its options changed. Retire it and add a new question instead.`);
    }
    if ([...q.correct].sort().join() !== [...old.correct].sort().join()) errors.push(`${at}: its correct answers changed.`);
    if (old.status === 'retired' && q.status !== 'retired') errors.push(`${at} was retired and is active again.`);
  }
  return errors;
}
