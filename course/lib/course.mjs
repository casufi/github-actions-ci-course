// Course registry helpers: load course.json and work out which task a PR is for.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const COURSE_FILE = fileURLToPath(new URL('../course.json', import.meta.url));

export function loadCourse(file = COURSE_FILE) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

export function allTasks(course) {
  return course.modules.flatMap((m) => m.tasks.map((t) => ({ ...t, module: m.id })));
}

export function findTask(course, id) {
  return allTasks(course).find((t) => t.id === id) ?? null;
}

export function findModule(course, id) {
  return course.modules.find((m) => m.id === id) ?? null;
}

// A PR title must start with a tag in square brackets:
//   [01.2] Add a manual workflow   -> a task
//   [01.quiz] Self-test            -> a self-test score
//   [course] Sync course updates   -> course maintenance, not graded
const TITLE_RE = /^\s*\[(?<tag>[^\]]+)\]\s*\S/;

export function parsePrTitle(title, course) {
  const match = TITLE_RE.exec(title ?? '');
  if (!match) {
    return { kind: 'invalid', reason: 'The PR title must start with a tag such as "[01.1]", "[01.quiz]", "[deps]" or "[course]".' };
  }
  const tag = match.groups.tag.trim().toLowerCase();

  if (tag === 'course') return { kind: 'course' };
  // Dependency updates (Dependabot's commit-message prefix, task 07.3): checked like a
  // task PR (integrity and every hygiene rule), but worth no points.
  if (tag === 'deps') return { kind: 'deps', module: course.modules.at(-1).id };

  const quiz = /^(\d{2})\.quiz$/.exec(tag);
  if (quiz) {
    const module = findModule(course, quiz[1]);
    if (!module) return { kind: 'invalid', reason: `Unknown module "${quiz[1]}".` };
    return { kind: 'quiz', module: module.id };
  }

  if (/^\d{2}\.\d+$/.test(tag)) {
    const task = findTask(course, tag);
    if (!task) return { kind: 'invalid', reason: `Unknown task "${tag}".` };
    return { kind: 'task', task: task.id, module: task.module };
  }

  return { kind: 'invalid', reason: `Unknown tag "[${tag}]".` };
}
