// Rebuild PROGRESS.md from scratch: every merged PR into `results` whose course-check passed,
// plus the self-test scores in progress/selftests.json.
//
// It recomputes everything on each run instead of "adding one task". That makes the bot
// idempotent: a skipped, cancelled or repeated run can never corrupt your progress.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { summary } from '../lib/actions.mjs';
import { loadCourse, parsePrTitle } from '../lib/course.mjs';
import { githubClient } from '../lib/github.mjs';
import { QUIZ_FILE } from '../lib/integrity.mjs';
import { renderProgress } from '../lib/progress.mjs';

const course = loadCourse();
const gh = githubClient();

const completed = {};
const pending = {};
const skipped = [];

// Some tasks (bots that act after a merge) can only be proven after the merge.
// course/checks/<task>.post.mjs exports `verify({ gh, pr })` -> { ok, reason }.
async function postMerge(task, pr) {
  const file = `course/checks/${task}.post.mjs`;
  if (!existsSync(file)) return { ok: true };
  const { default: verify } = await import(pathToFileURL(file).href);
  try {
    return await verify({ gh, pr });
  } catch (err) {
    return { ok: false, reason: `post-merge check failed: ${err.message}` };
  }
}
for (const pr of await gh.mergedPulls(course.resultsBranch)) {
  const parsed = parsePrTitle(pr.title, course);
  if (parsed.kind !== 'task' || completed[parsed.task]) continue;
  const check = await gh.latestCheckRun(pr.head.sha, course.checkName);
  if (check?.conclusion !== 'success') {
    skipped.push(`#${pr.number} (${parsed.task}): ${course.checkName} was ${check?.conclusion ?? 'missing'}`);
    continue;
  }
  const post = await postMerge(parsed.task, pr);
  if (!post.ok) {
    pending[parsed.task] = { pr: pr.number, date: pr.merged_at.slice(0, 10), reason: post.reason };
    continue;
  }
  delete pending[parsed.task];
  completed[parsed.task] = { pr: pr.number, date: pr.merged_at.slice(0, 10) };
}

let quiz = {};
try {
  quiz = JSON.parse(readFileSync(QUIZ_FILE, 'utf8'));
} catch {
  // No self-tests yet.
}

const markdown = renderProgress(course, completed, quiz, { pending });
writeFileSync('PROGRESS.md', markdown);

summary(
  [
    `### Progress rebuilt`,
    `Completed tasks: ${Object.keys(completed).join(', ') || 'none'}`,
    Object.keys(pending).length ? `Waiting for post-merge proof: ${Object.keys(pending).join(', ')}` : '',
    skipped.length ? `\nNot counted (merged without a passing check):\n${skipped.map((s) => `- ${s}`).join('\n')}` : '',
  ].join('\n'),
);
