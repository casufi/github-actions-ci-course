// Integrity rules: a task PR may not change the course itself.
// This keeps grading honest and keeps `results` easy to sync with `main`.

const PROTECTED = [
  { test: (f) => f.startsWith('course/'), why: 'the course engine' },
  { test: (f) => /^\.github\/workflows\/course-[^/]+$/.test(f), why: 'a course workflow' },
  { test: (f) => f.startsWith('progress/'), why: 'progress data (only a [NN.quiz] PR may edit progress/selftests.json)' },
  { test: (f) => ['PROGRESS.md', 'LICENSE', 'README.md', 'package.json', 'package-lock.json', '.nvmrc'].includes(f), why: 'a course file' },
  { test: (f) => ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md', 'REVIEW.md'].includes(f) || f.startsWith('docs/'), why: 'the course guide or the AI review rules' },
  {
    // Module READMEs are course content; each module's playground/ is yours to edit.
    test: (f) => f.startsWith('modules/') && !/^modules\/[^/]+\/playground\//.test(f),
    why: 'module content (only modules/*/playground/ is editable)',
  },
];

export const QUIZ_FILE = 'progress/selftests.json';

export function checkIntegrity(parsed, changedFiles) {
  if (parsed.kind === 'course') return [];
  // Reset PRs have their own rules: course/lib/reset.mjs (checkResetFiles).
  if (parsed.kind === 'reset') return [];
  if (parsed.kind === 'quiz') {
    return changedFiles
      .filter((f) => f !== QUIZ_FILE)
      .map((f) => `${f}: a self-test PR may only change ${QUIZ_FILE}`);
  }
  const problems = [];
  for (const file of changedFiles) {
    const rule = PROTECTED.find((r) => r.test(file));
    if (rule) problems.push(`${file}: do not change ${rule.why} in a task PR`);
  }
  return problems;
}

// Validate the self-test file a [NN.quiz] PR submits.
export function checkQuizFile(data, moduleId, maxScore) {
  const problems = [];
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return [`${QUIZ_FILE} must contain a JSON object like {"01": 7}`];
  }
  for (const [key, value] of Object.entries(data)) {
    if (!/^\d{2}$/.test(key)) problems.push(`key "${key}" must be a two-digit module id`);
    if (value !== null && !(Number.isInteger(value) && value >= 0 && value <= maxScore)) {
      problems.push(`module ${key}: score must be null or an integer from 0 to ${maxScore}`);
    }
  }
  if (data[moduleId] === null || data[moduleId] === undefined) {
    problems.push(`set a score for module ${moduleId}`);
  }
  return problems;
}
