// npm run update:check            What changed in the course template since your copy took it.
// npm run update:check -- <path>  The full diff of one file or folder, for example a module README.
// npm run update                  Do the next step of the update (open PR 1 or PR 2), or say you are done.
//
// An update reaches your copy in two pull requests (README, "Course updates"):
//   step 1: upstream/main -> branch course-update -> PR into your main
//   step 2: your main     -> branch course-sync   -> PR into your results
// Run `npm run update` once for each step: it opens the PR you need next, and tells you to
// merge it and run the command again. Both commands work on any branch, a task branch
// included: they only read, fetch and push branches on GitHub, and never touch your working
// tree or your local branches.
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { git, showFile } from '../lib/git.mjs';
import { SYNC_BRANCH, TEMPLATE_REPO, UPDATE_BRANCH, changelogSince, nextStep, prBody, repoFromUrl } from '../lib/update.mjs';

const { values, positionals } = parseArgs({ allowPositionals: true, options: { check: { type: 'boolean' } } });

const fail = (msg) => {
  console.error(`✖ ${msg}`);
  process.exit(1);
};
const remoteUrl = (name) => {
  try {
    return git(['config', '--get', `remote.${name}.url`]);
  } catch {
    return null;
  }
};
const count = (range) => Number(git(['rev-list', '--count', range]));
const version = (ref) => {
  try {
    return JSON.parse(showFile(ref, 'course/course.json') ?? '{}').version ?? 'unknown';
  } catch {
    return 'unknown';
  }
};

// --- Where are we? ---
try {
  git(['rev-parse', '--git-dir']);
} catch {
  fail('Run this inside your course copy (a git repository).');
}
const copy = repoFromUrl(remoteUrl('origin'));
if (!copy) fail('The remote "origin" is not a GitHub repository. Run this in your course copy.');
if (copy.toLowerCase() === TEMPLATE_REPO.toLowerCase()) {
  fail(`"origin" is the course template ${TEMPLATE_REPO} itself. Run this in your own copy of the course.`);
}
if (!remoteUrl('upstream')) {
  fail(
    `Your copy has no remote "upstream" (the course template). Add it once:\n  git remote add upstream https://github.com/${TEMPLATE_REPO}.git`,
  );
}

try {
  git(['fetch', '--quiet', '--no-tags', 'upstream', 'main']);
  git(['fetch', '--quiet', '--no-tags', '--prune', 'origin']);
} catch (err) {
  fail(`git fetch failed: ${err.stderr?.trim() || err.message}`);
}
const results = JSON.parse(showFile('origin/main', 'course/course.json') ?? '{}').resultsBranch ?? 'results';
for (const ref of ['upstream/main', 'origin/main', `origin/${results}`]) {
  try {
    git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]);
  } catch {
    fail(`${ref} does not exist. Is this a course copy set up as in the README's Getting started?`);
  }
}
const notInMain = count('origin/main..upstream/main');
const notInResults = count(`origin/${results}..origin/main`);

// --- npm run update:check ---
if (values.check) {
  if (positionals.length) {
    // A file's diff, printed straight to the terminal with git's colours and without a pager.
    execFileSync('git', ['--no-pager', 'diff', '--color=auto', 'origin/main', 'upstream/main', '--', ...positionals], {
      stdio: 'inherit',
    });
    process.exit(0);
  }
  const mine = version('origin/main');
  const theirs = version('upstream/main');
  console.log(`Your copy: course ${mine} (your main).  Template: course ${theirs}.`);
  if (notInMain === 0) {
    console.log('\n✔ Your main has every course change.');
    if (notInResults > 0) {
      console.log(`  ${notInResults} commit(s) of your main are not in ${results} yet: run \`npm run update\` for step 2.`);
    }
    process.exit(0);
  }
  console.log(`\n${notInMain} new commit(s) in the template. The pull requests behind them:\n`);
  console.log(git(['--no-pager', 'log', '--oneline', '--first-parent', 'origin/main..upstream/main']));
  const notes = changelogSince(showFile('upstream/main', 'CHANGELOG.md'), mine);
  if (notes) console.log(`\nWhat changed (CHANGELOG.md):\n\n${notes}`);
  console.log(`\nFiles:\n\n${git(['--no-pager', 'diff', '--stat', 'origin/main', 'upstream/main'])}`);
  console.log(
    [
      '',
      'Next:',
      '  npm run update:check -- <file>   the full diff of one file, for example',
      '                                   npm run update:check -- modules/03-permissions-and-security/README.md',
      '  npm run update                   bring the update into your copy (step 1)',
    ].join('\n'),
  );
  process.exit(0);
}

// --- npm run update ---
try {
  execFileSync('gh', ['auth', 'status'], { stdio: 'ignore' });
} catch {
  fail('gh is not installed or not logged in. Run "gh auth login", then: npm run update');
}
const openPr = (base, head) =>
  execFileSync(
    'gh',
    ['pr', 'list', '--repo', copy, '--base', base, '--head', head, '--state', 'open', '--json', 'url', '--jq', '.[0].url // ""'],
    { encoding: 'utf8' },
  ).trim() || null;
// Point the temporary branch on GitHub at `ref`. The course only moves forward, so this is a
// fast-forward even when an old branch of that name is left from an earlier update.
const pushBranch = (ref, branch) => {
  try {
    git(['push', '--quiet', 'origin', `${ref}:refs/heads/${branch}`]);
  } catch (err) {
    fail(
      `Could not push ${branch}: ${err.stderr?.trim() || err.message}\n` +
        `If an old ${branch} branch on GitHub is not part of the course history, delete it on GitHub and run npm run update again.`,
    );
  }
};
const createPr = (base, head, title, summary) =>
  execFileSync('gh', ['pr', 'create', '--repo', copy, '--base', base, '--head', head, '--title', title, '--body', prBody(summary)], {
    encoding: 'utf8',
  }).trim();

const next = nextStep({
  notInMain,
  notInResults,
  pr1: notInMain > 0 ? openPr('main', UPDATE_BRANCH) : null,
  pr2: notInMain === 0 && notInResults > 0 ? openPr(results, SYNC_BRANCH) : null,
});

if (next.step === 1) {
  pushBranch('upstream/main', UPDATE_BRANCH);
  const url = next.url ?? createPr('main', UPDATE_BRANCH, '[course] Course update', `Course update to ${version('upstream/main')}.`);
  console.log(`Step 1 of 2: the course update for your main.\n\n${next.url ? '✔ Already open (now up to date with the template)' : '✔ Opened'}: ${url}`);
  console.log('\nWait for its checks, merge it on GitHub, then run `npm run update` again for step 2.');
} else if (next.step === 2) {
  pushBranch('origin/main', SYNC_BRANCH);
  const url = next.url ?? createPr(results, SYNC_BRANCH, '[course] Sync course updates', `Bring course ${version('origin/main')} from main into ${results}.`);
  console.log(`Step 2 of 2: bring your updated main into ${results}.\n\n${next.url ? '✔ Already open (now up to date with your main)' : '✔ Opened'}: ${url}`);
  console.log(`\nWait for course-check, merge it on GitHub, then run \`npm run update\` once more to confirm.`);
} else {
  const branch = git(['branch', '--show-current']);
  console.log(`✔ Your copy is up to date: course ${version('origin/main')} in main and ${results}.`);
  if (branch === results) {
    console.log(`\nUpdate your local ${results}: git pull`);
  } else if (branch) {
    console.log(
      `\nUpdate your local ${results}: git fetch origin && git branch -f ${results} origin/${results}` +
        `\nYou are on ${branch}. To bring the update into it too: git merge origin/${results}, then push.`,
    );
  }
}
