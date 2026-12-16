// Redoing a module: which files a reset puts back, and how resets change the score.
// Pure functions only, like progress.mjs. Used by course-check, the progress bot and
// `npm run reset` (course/scripts/reset.mjs).
import { activeModules, allTasks, findModule } from './course.mjs';
import { SELFTESTS_FILE } from './integrity.mjs';

// "03" -> ["03"], "all" -> every active module.
export function resetModules(course, target) {
  if (target === 'all') return activeModules(course).map((m) => m.id);
  const m = findModule(course, target);
  return m && m.status !== 'retired' ? [m.id] : [];
}

// Whose score a reset clears: like resetModules, but "all" also clears retired modules, so
// starting over really starts from 0 (a retired module has no files to put back).
export function scoreModules(course, target) {
  return target === 'all' ? course.modules.map((m) => m.id) : resetModules(course, target);
}

// Does `file` belong to what module `id` ships and the learner changes? Its playground,
// its workflows (.github/workflows/mNN-*.yml) and the extra paths in course.json.
export function inResetScope(course, id, file) {
  const m = findModule(course, id);
  if (!m) return false;
  if (file.startsWith(`modules/${m.slug}/playground/`)) return true;
  if (new RegExp(`^\\.github/workflows/m${id}-[^/]+\\.ya?ml$`).test(file)) return true;
  return (m.reset?.paths ?? []).some((p) => file === p || file.startsWith(`${p.replace(/\/$/, '')}/`));
}

const inAnyScope = (course, modules, file) => modules.some((id) => inResetScope(course, id, file));

// Which files a reset changes. mainFiles/resultsFiles: { path: blobId } of each branch.
// restore: in main and differs on results (or is missing there); remove: only on results.
export function planReset(course, modules, mainFiles, resultsFiles) {
  const restore = Object.keys(mainFiles)
    .filter((f) => inAnyScope(course, modules, f) && resultsFiles[f] !== mainFiles[f])
    .sort();
  const remove = Object.keys(resultsFiles)
    .filter((f) => inAnyScope(course, modules, f) && !(f in mainFiles))
    .sort();
  return { restore, remove };
}

// course-check: a reset PR may only change the modules' files and the self-test file...
export function checkResetFiles(course, modules, changedFiles) {
  return changedFiles
    .filter((f) => f !== SELFTESTS_FILE && !inAnyScope(course, modules, f))
    .map((f) => `${f}: a reset PR may only change the files of module ${modules.join(', ')}`);
}

// ...and afterwards those files must match main exactly, and their self-test be cleared.
export function checkResetResult(course, modules, mainFiles, headFiles, quiz, scoreIds = modules) {
  const { restore, remove } = planReset(course, modules, mainFiles, headFiles);
  const problems = [
    ...restore.map((f) => `${f}: differs from main (put it back with git restore --source=origin/main)`),
    ...remove.map((f) => `${f}: does not exist in main, delete it`),
  ];
  for (const id of scoreIds) {
    if (quiz && Number.isInteger(quiz[id])) problems.push(`${SELFTESTS_FILE}: set module ${id} to null`);
  }
  return problems;
}

// What the progress bot does with a merged PR: 'reset', 'quiz', 'task' or null (ignored).
// PRs for retired tasks and modules still count: course-check refused new ones, so every
// merged one passed before the retirement, and its points stay.
export function ledgerAction(parsed) {
  return ['reset', 'quiz', 'task'].includes(parsed.kind) ? parsed.kind : null;
}

// The progress bot replays merged PRs in merge order through this ledger.
//   complete(task, info): the first passing PR of a task in the current attempt counts;
//   quiz(module, score, info): the best quiz score of the current attempt counts;
//   reset(modules, info): those modules' tasks and quiz go back to To do; the attempt ends.
export function createLedger(course) {
  const completed = {};
  const pending = {};
  const quizzes = {}; // module -> { score, pr, date }: best quiz of the current attempt
  const attempts = {}; // module -> number of the current attempt (1 when never reset)
  const history = []; // finished attempts, oldest first
  const moduleOf = Object.fromEntries(allTasks(course).map((t) => [t.id, t.module]));

  return {
    completed,
    pending,
    quizzes,
    attempts,
    history,
    isDone: (task) => Boolean(completed[task]),
    complete(task, info) {
      delete pending[task];
      completed[task] = info;
    },
    pend(task, info) {
      pending[task] = info;
    },
    quiz(module, score, info) {
      if (!quizzes[module] || score > quizzes[module].score) quizzes[module] = { score, ...info };
    },
    reset(modules, info) {
      for (const id of modules) {
        const tasks = {};
        for (const [task, done] of Object.entries(completed)) {
          if (moduleOf[task] !== id) continue;
          tasks[task] = done;
          delete completed[task];
        }
        for (const task of Object.keys(pending)) if (moduleOf[task] === id) delete pending[task];
        // A retired module with nothing to clear leaves no line in the history.
        if (findModule(course, id)?.status === 'retired' && !Object.keys(tasks).length && !quizzes[id]) continue;
        const attempt = attempts[id] ?? 1;
        history.push({ module: id, attempt, tasks, quiz: quizzes[id]?.score ?? null, endedBy: info });
        delete quizzes[id];
        attempts[id] = attempt + 1;
      }
    },
  };
}
