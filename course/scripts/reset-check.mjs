// course-check step for [NN.reset] and [all.reset] PRs: after the PR, the module's files
// must match main exactly, and its self-test score must be cleared.
// MAIN_REF is a commit of main (the workflow fetches it); HEAD is the PR's merge commit.
import { annotate, summary } from '../lib/actions.mjs';
import { loadCourse } from '../lib/course.mjs';
import { listFiles, showFile } from '../lib/git.mjs';
import { SELFTESTS_FILE } from '../lib/integrity.mjs';
import { checkResetResult, resetModules, scoreModules } from '../lib/reset.mjs';

const course = loadCourse();
const modules = resetModules(course, process.env.MODULE);
const quizText = showFile('HEAD', SELFTESTS_FILE);
const quiz = quizText ? JSON.parse(quizText) : null;
const problems = checkResetResult(course, modules, listFiles(process.env.MAIN_REF), listFiles('HEAD'), quiz, scoreModules(course, process.env.MODULE));

for (const p of problems) annotate('error', p, { title: 'Reset' });
summary(
  problems.length
    ? `### ❌ Reset\n\n${problems.map((p) => `- ${p}`).join('\n')}`
    : `### ✅ Reset\n\nModule ${modules.join(', ')} matches the course. After the merge its tasks are To do again.`,
);
process.exit(problems.length ? 1 : 0);
