// Step 2 of course-check: make sure the PR does not change the course itself.
import { readFileSync } from 'node:fs';
import { annotate, summary } from '../lib/actions.mjs';
import { loadCourse } from '../lib/course.mjs';
import { githubClient } from '../lib/github.mjs';
import { QUIZ_FILE, checkIntegrity, checkQuizFile } from '../lib/integrity.mjs';
import { checkResetFiles, resetModules } from '../lib/reset.mjs';

const { KIND: kind, MODULE: module, PR_NUMBER: prNumber } = process.env;
const course = loadCourse();
const files = await githubClient().pullFiles(prNumber);

const problems = checkIntegrity({ kind }, files);
if (kind === 'reset') problems.push(...checkResetFiles(course, resetModules(course, module), files));
if (kind === 'quiz') {
  let data;
  try {
    data = JSON.parse(readFileSync(QUIZ_FILE, 'utf8'));
  } catch (err) {
    problems.push(`${QUIZ_FILE} is not valid JSON: ${err.message}`);
  }
  if (data !== undefined) problems.push(...checkQuizFile(data, module, course.quizMaxScore));
}

for (const p of problems) annotate('error', p, { title: 'Integrity' });
summary(
  problems.length
    ? `### ❌ Integrity\n\n${problems.map((p) => `- ${p}`).join('\n')}`
    : `### ✅ Integrity\n\n${files.length} changed file(s), ${kind === 'reset' ? `all of them files of module ${module}` : 'none of them course files'}.`,
);
process.exit(problems.length ? 1 : 0);
