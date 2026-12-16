// npm run quiz -- 03              Take the module 03 quiz and submit it as a PR.
// npm run quiz -- 03 --practice   Take it without saving or submitting anything.
// npm run quiz -- 03 --submit     Submit the answers you saved last time.
//
// 8 questions are picked from the module's bank (course/quiz/03.json). Some have more than
// one correct option: pick all you think are right. Each correct pick gives +1, each wrong
// pick -1, never below 0 per question; the total is scaled to 8. After the last question you
// see the review: your picks, the correct options, an explanation and where to read more.
//
// Submitting: in a temporary worktree (your folder and branches stay as they are) the
// command creates branch quiz/03-<time> from origin/results, writes your answers to
// progress/quiz/03.json, pushes it and opens the PR "[03.quiz] Quiz". course-check computes
// the score from the answers; merge the PR and PROGRESS.md shows it. The best score counts.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { findModule, loadCourse } from '../lib/course.mjs';
import { git } from '../lib/git.mjs';
import { answersFile, isCorrect, loadBank, newSeed, scoreAnswers, scoreQuestion, selectQuestions } from '../lib/quiz.mjs';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { practice: { type: 'boolean' }, submit: { type: 'boolean' }, web: { type: 'boolean' } },
});

const fail = (msg) => {
  console.error(`✖ ${msg}`);
  process.exit(1);
};

const course = loadCourse();
const id = positionals[0] ?? '';
if (!/^\d{2}$/.test(id)) fail('Usage: npm run quiz -- <module number, like 03> [--practice | --submit]');
const module = findModule(course, id);
if (!module || module.status === 'retired') fail(`Unknown or retired module "${id}".`);
const bank = loadBank(id);
if (!bank) fail(`Module ${id} has no quiz yet.`);
if (values.web) fail('The browser version is not ready yet. Run the quiz in the terminal for now.');

const max = course.quizMaxScore;
const savedFile = join(git(['rev-parse', '--git-common-dir']), 'course-quiz', `${id}.json`);
const readme = `modules/${module.slug}/README.md`;
const letters = 'ABCDEFGH';

// Read answers line by line. A queue instead of rl.question(), so piped input works too.
const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
const lines = [];
const waiting = [];
let closed = false;
rl.on('line', (line) => (waiting.length ? waiting.shift()(line) : lines.push(line)));
rl.on('close', () => {
  closed = true;
  while (waiting.length) waiting.shift()(null);
});
async function ask(prompt) {
  process.stdout.write(prompt);
  const line = lines.length ? lines.shift() : closed ? null : await new Promise((r) => waiting.push(r));
  if (line === null) fail('Input ended before the quiz was finished. Nothing was saved.');
  return line.trim();
}

async function takeQuiz() {
  const seed = newSeed();
  const questions = selectQuestions(bank, seed);
  const answers = {};
  console.log(`\nModule ${id} quiz: ${questions.length} questions. Each may have one or more correct options.`);
  console.log('Each correct pick gives a point, each wrong pick takes one away (never below 0 per question).');
  console.log('Type the letters of every option you pick (for example: A or AC), "?" for the module section, "<" to go back.\n');
  for (let i = 0; i < questions.length; ) {
    const q = questions[i];
    console.log(`Question ${i + 1}/${questions.length} (choose all that apply). ${q.text}`);
    q.options.forEach((o, n) => console.log(`  ${letters[n]}) ${o}`));
    const input = (await ask('Your answer: ')).toUpperCase().replace(/[\s,]/g, '');
    if (input === '?') {
      console.log(`  Read: ${readme}${q.section}\n`);
      continue;
    }
    if (input === '<') {
      i = Math.max(0, i - 1);
      console.log('');
      continue;
    }
    const picks = [...new Set(input)];
    if (!picks.length || picks.some((c) => letters.indexOf(c) < 0 || letters.indexOf(c) >= q.options.length)) {
      console.log(`  Pick one or more of ${letters.slice(0, q.options.length).split('').join(', ')}.\n`);
      continue;
    }
    answers[q.id] = picks.map((c) => q.options[letters.indexOf(c)]);
    console.log('');
    i++;
  }
  return { module: id, seed, answers };
}

function review(data) {
  const questions = selectQuestions(bank, data.seed);
  const result = scoreAnswers(bank, data.answers, max);
  console.log('Review\n');
  questions.forEach((q, n) => {
    const picked = data.answers[q.id] ?? [];
    const s = scoreQuestion(q, picked);
    console.log(`${s.got === s.max ? '✔' : s.got ? '◐' : '✖'} ${n + 1}. ${q.text}  (${s.got}/${s.max})`);
    for (const o of q.options) {
      const mark = isCorrect(q, o) ? '✔' : ' ';
      console.log(`   ${mark} ${picked.includes(o) ? '[you]' : '     '} ${o}`);
    }
    console.log(`   ${q.explain}`);
    console.log(`   Read: ${readme}${q.section}${q.docs ? `  ·  ${q.docs}` : ''}\n`);
  });
  console.log(`Score: ${result.score}/${max} (${result.got} of ${result.max} answer points).`);
}

function submit(data) {
  try {
    execFileSync('gh', ['auth', 'status'], { stdio: 'ignore' });
  } catch {
    fail(`gh is not installed or not logged in. Run "gh auth login", then: npm run quiz -- ${id} --submit`);
  }
  const results = course.resultsBranch;
  try {
    git(['fetch', '--no-tags', 'origin', results]);
  } catch (err) {
    fail(`Could not fetch ${results} from origin. Run this in your course copy. (${err.stderr?.trim() ?? err.message})`);
  }
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  const branch = `quiz/${id}-${stamp}`;
  const dir = mkdtempSync(join(tmpdir(), 'course-quiz-'));
  git(['worktree', 'add', '--quiet', '-b', branch, dir, `origin/${results}`]);
  try {
    const file = join(dir, answersFile(id));
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
    git(['add', '--', answersFile(id)], { cwd: dir });
    const title = `[${id}.quiz] Quiz`;
    git(['commit', '--quiet', '--allow-empty', '-m', title], { cwd: dir });
    git(['push', '--quiet', 'origin', `${branch}:refs/heads/${branch}`]);
    const { score } = scoreAnswers(bank, data.answers, max);
    // "## Summary" and "## Changelog" so that the module 05/08 description check passes too.
    const body = [
      '## Summary',
      '',
      `Module ${id} quiz answers (seed \`${data.seed}\`). Expected score: ${score}/${max}; course-check computes it.`,
      '',
      '## Changelog',
      '',
      '- none',
    ].join('\n');
    const url = execFileSync('gh', ['pr', 'create', '--base', results, '--head', branch, '--title', title, '--body', body], {
      encoding: 'utf8',
    }).trim();
    console.log(`\n✔ Opened ${url}\nWait for course-check, then merge it. The best score of the module counts.`);
  } finally {
    git(['worktree', 'remove', '--force', dir]);
    try {
      git(['branch', '-D', branch]);
    } catch {
      // Already gone.
    }
  }
}

try {
  if (values.submit) {
    if (!existsSync(savedFile)) fail(`No saved answers for module ${id}. Take the quiz first: npm run quiz -- ${id}`);
    submit(JSON.parse(readFileSync(savedFile, 'utf8')));
  } else {
    const data = await takeQuiz();
    review(data);
    if (values.practice) {
      console.log('\nPractice run: nothing saved.');
    } else {
      mkdirSync(dirname(savedFile), { recursive: true });
      writeFileSync(savedFile, `${JSON.stringify(data, null, 2)}\n`);
      const answer = (await ask('\nOpen a PR with these answers? (Y/n) ')).toLowerCase();
      if (answer === '' || answer === 'y' || answer === 'yes') submit(data);
      else console.log(`Saved. Submit later with: npm run quiz -- ${id} --submit`);
    }
  }
} finally {
  rl.close();
}
