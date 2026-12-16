// Course registry helpers: load course.json and work out which task a PR is for.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const COURSE_FILE = fileURLToPath(new URL('../course.json', import.meta.url));

export function loadCourse(file = COURSE_FILE) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

// Every task ever published, retired ones included. Each task gets its module id and a
// `retired` flag: a task is retired when it, or its whole module, has "status": "retired".
export function allTasks(course) {
  return course.modules.flatMap((m) =>
    m.tasks.map((t) => ({ ...t, module: m.id, retired: t.status === 'retired' || m.status === 'retired' })),
  );
}

// The tasks a learner can still do. Retired tasks keep the points of those who did them,
// but course-check accepts no new PRs for them (see docs/changing-the-course.md).
export function activeTasks(course) {
  return allTasks(course).filter((t) => !t.retired);
}

export function activeModules(course) {
  return course.modules.filter((m) => m.status !== 'retired');
}

export function findTask(course, id) {
  return allTasks(course).find((t) => t.id === id) ?? null;
}

export function findModule(course, id) {
  return course.modules.find((m) => m.id === id) ?? null;
}

// A PR title must start with a tag in square brackets:
//   [01.2] Add a manual workflow   -> a task
//   [01.quiz] Quiz                 -> quiz answers, scored by course-check (optional bonus)
//   [03.reset] Redo module 03      -> start module 03 again (its tasks go back to To do)
//   [all.reset] Start over         -> the same for every module
//   [course] Sync course updates   -> course maintenance, not graded
const TITLE_RE = /^\s*\[(?<tag>[^\]]+)\]\s*\S/;

export function parsePrTitle(title, course) {
  const match = TITLE_RE.exec(title ?? '');
  if (!match) {
    return { kind: 'invalid', reason: 'The PR title must start with a tag such as "[01.1]", "[01.quiz]", "[01.reset]", "[deps]" or "[course]".' };
  }
  const tag = match.groups.tag.trim().toLowerCase();

  if (tag === 'course') return { kind: 'course' };
  // Dependency updates (Dependabot's commit-message prefix, task 07.3): checked like a
  // task PR (integrity and every hygiene rule), but worth no points.
  if (tag === 'deps') return { kind: 'deps', module: course.modules.at(-1).id };

  const reset = /^(\d{2}|all)\.reset$/.exec(tag);
  if (reset) {
    if (reset[1] === 'all') return { kind: 'reset', module: 'all' };
    const module = findModule(course, reset[1]);
    if (!module) return { kind: 'invalid', reason: `Unknown module "${reset[1]}".` };
    if (module.status === 'retired') return { kind: 'invalid', reason: `Module ${module.id} is retired; there is nothing to redo.` };
    return { kind: 'reset', module: module.id };
  }

  const quiz = /^(\d{2})\.quiz$/.exec(tag);
  if (quiz) {
    const module = findModule(course, quiz[1]);
    if (!module) return { kind: 'invalid', reason: `Unknown module "${quiz[1]}".` };
    return module.status === 'retired'
      ? { kind: 'quiz', module: module.id, retired: true, replacedBy: module.replacedBy ?? null }
      : { kind: 'quiz', module: module.id };
  }

  if (/^\d{2}\.\d+$/.test(tag)) {
    const task = findTask(course, tag);
    if (!task) return { kind: 'invalid', reason: `Unknown task "${tag}".` };
    // The progress bot still counts old PRs for a retired task; course-check rejects new ones.
    return task.retired
      ? { kind: 'task', task: task.id, module: task.module, retired: true, replacedBy: replacementOf(course, task) }
      : { kind: 'task', task: task.id, module: task.module };
  }

  return { kind: 'invalid', reason: `Unknown tag "[${tag}]".` };
}

// The active task that took over a retired one: the task whose `replaces` names it (or
// names a task that replaced it), or null when the task was retired without a successor.
export function replacementOf(course, task) {
  const tasks = allTasks(course);
  let current = task;
  for (let i = 0; i < tasks.length && current; i++) {
    const next = tasks.find((t) => t.replaces === current.id);
    if (!next) return null;
    if (!next.retired) return next.id;
    current = next;
  }
  return null;
}

// Why a PR for a retired task or module is refused, in words for the learner.
export function retiredReason(parsed) {
  const what = parsed.kind === 'quiz' ? `The module ${parsed.module} quiz` : `Task ${parsed.task}`;
  const instead = parsed.replacedBy ? ` Do ${parsed.replacedBy} instead.` : '';
  return `${what} is retired: the course no longer accepts new PRs for it. If you already completed it, you keep its points.${instead}`;
}
