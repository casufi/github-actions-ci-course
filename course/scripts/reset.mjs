// npm run reset -- 03     Redo module 03: its tasks and quiz score go back to To do.
// npm run reset -- all    Start the whole course over, with a clean score.
//
// What it does, so you can also do it by hand (README, "Redoing a module"):
//   1. git fetch origin; compare the module's files on origin/results with origin/main.
//   2. In a temporary worktree (your working folder and branches are not touched), create
//      branch reset/03-<time> from origin/results, put the module's files back as main has
//      them, clear the module's self-test score, commit, push.
//   3. gh pr create --base results --title "[03.reset] Redo module 03".
// course-check verifies the PR; after you merge it, PROGRESS.md shows the module as To do.
//
// Options: --yes (no confirmation prompt), --dry-run (show the plan, change nothing).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { findModule, loadCourse } from '../lib/course.mjs';
import { git, listFiles, showFile } from '../lib/git.mjs';
import { SELFTESTS_FILE } from '../lib/integrity.mjs';
import { planReset, resetModules, scoreModules } from '../lib/reset.mjs';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { yes: { type: 'boolean', short: 'y' }, 'dry-run': { type: 'boolean' } },
});

const fail = (msg) => {
  console.error(`✖ ${msg}`);
  process.exit(1);
};

const course = loadCourse();
const target = (positionals[0] ?? '').toLowerCase();
if (!/^(\d{2}|all)$/.test(target)) fail('Usage: npm run reset -- <module number, like 03> | all');
const modules = resetModules(course, target);
if (!modules.length) fail(`Unknown or retired module "${target}".`);

const results = course.resultsBranch;
const label = target === 'all' ? 'all modules' : `module ${target}`;
const tag = `[${target}.reset]`;

console.log(`Fetching origin/main and origin/${results}...`);
try {
  git(['fetch', '--no-tags', 'origin', 'main', results]);
} catch (err) {
  fail(`Could not fetch main and ${results} from origin. Run this in your course copy. (${err.stderr?.trim() ?? err.message})`);
}
const mainRef = 'origin/main';
const resultsRef = `origin/${results}`;
const plan = planReset(course, modules, listFiles(mainRef), listFiles(resultsRef));

// The score you are giving up, read from PROGRESS.md on results.
const progress = showFile(resultsRef, 'PROGRESS.md') ?? '';
const done = progress
  .split('\n')
  .filter((line) => line.includes('✅') && modules.some((id) => line.startsWith(`| ${id}.`)))
  .map((line) => line.split('|').map((c) => c.trim()))
  .map((cells) => `${cells[1]} (${cells[4]} points)`);
const quizText = showFile(resultsRef, SELFTESTS_FILE);
const quiz = quizText ? JSON.parse(quizText) : null;
const scoreIds = scoreModules(course, target);
const quizScores = scoreIds.filter((id) => Number.isInteger(quiz?.[id])).map((id) => `${id}: ${quiz[id]}/${course.quizMaxScore}`);

console.log(`\nReset ${label}. After you merge the PR:`);
console.log(`  Tasks that go back to To do: ${done.length ? done.join(', ') : 'none done yet'}`);
console.log(`  Old self-test scores cleared: ${quizScores.length ? quizScores.join(', ') : 'none'}`);
console.log(`  Files put back as the course ships them (${plan.restore.length}):`);
for (const f of plan.restore) console.log(`    ${f}`);
console.log(`  Files you created that are deleted (${plan.remove.length}):`);
for (const f of plan.remove) console.log(`    ${f}`);
const notes = modules.flatMap((id) => findModule(course, id).reset?.notes ?? []);
console.log('\nGood to know:');
console.log('  - Settings outside the repository (rulesets, GitHub Apps, secrets, releases) stay as they are.');
console.log('  - The module quiz score is cleared too; take the quiz again with npm run quiz.');
console.log('  - Earlier attempts stay listed under "Redone modules" in PROGRESS.md, without points.');
for (const n of notes) console.log(`  - ${n}`);

if (values['dry-run']) {
  console.log('\nDry run: nothing changed.');
  process.exit(0);
}
// gh must be installed and logged in before we push anything.
try {
  execFileSync('gh', ['auth', 'status'], { stdio: 'ignore' });
} catch {
  fail('gh is not installed or not logged in. Run "gh auth login" first.');
}
if (!values.yes) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = (await rl.question(`\nType ${target} to confirm: `)).trim().toLowerCase();
  rl.close();
  if (answer !== target) fail('Not confirmed. Nothing changed.');
}

const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
const branch = `reset/${target}-${stamp}`;
const dir = mkdtempSync(join(tmpdir(), 'course-reset-'));
const inTree = { cwd: dir };
git(['worktree', 'add', '--quiet', '-b', branch, dir, resultsRef]);
try {
  if (plan.restore.length) git(['checkout', mainRef, '--', ...plan.restore], inTree);
  if (plan.remove.length) git(['rm', '--quiet', '--', ...plan.remove], inTree);
  if (quizScores.length) {
    const file = join(dir, SELFTESTS_FILE);
    const data = JSON.parse(readFileSync(file, 'utf8'));
    for (const id of scoreIds) if (id in data) data[id] = null;
    writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
    git(['add', '--', SELFTESTS_FILE], inTree);
  }
  const title = `${tag} Redo ${label}`;
  // --allow-empty: a module you never started has nothing to put back, but the reset still counts.
  git(['commit', '--quiet', '--allow-empty', '-m', title], inTree);
  git(['push', '--quiet', 'origin', `${branch}:refs/heads/${branch}`]);
  // "## Summary" and "## Changelog" so that the module 05/08 description check passes too.
  const body = [
    '## Summary',
    '',
    `Start ${label} again: the files are back as the course ships them, and after the merge the tasks are To do.`,
    `Restored: ${plan.restore.length} file(s). Deleted: ${plan.remove.length} file(s).`,
    '',
    '## Changelog',
    '',
    '- none',
  ].join('\n');
  const url = execFileSync('gh', ['pr', 'create', '--base', results, '--head', branch, '--title', title, '--body', body], {
    encoding: 'utf8',
  }).trim();
  console.log(`\n✔ Opened ${url}`);
  console.log('Wait for course-check, merge it, then start the module again with a new task PR.');
} finally {
  git(['worktree', 'remove', '--force', dir]);
  // The branch lives on GitHub now; drop the local copy so your branches stay as they were.
  try {
    git(['branch', '-D', branch]);
  } catch {
    // Already gone.
  }
}
