// Render PROGRESS.md locally with no tasks done. Used once to create the file.
import { writeFileSync } from 'node:fs';
import { loadCourse } from '../lib/course.mjs';
import { renderProgress } from '../lib/progress.mjs';

const course = loadCourse();
const quiz = Object.fromEntries(course.modules.map((m) => [m.id, null]));
writeFileSync('PROGRESS.md', renderProgress(course, {}, quiz));
