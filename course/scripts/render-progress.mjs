// Preview PROGRESS.md locally with no tasks done. Prints to stdout so the frozen
// PROGRESS.md stub on `main` is never overwritten (docs/changing-the-course.md).
import { loadCourse } from '../lib/course.mjs';
import { renderProgress } from '../lib/progress.mjs';

const course = loadCourse();
const quiz = Object.fromEntries(course.modules.map((m) => [m.id, null]));
process.stdout.write(renderProgress(course, {}, quiz));
