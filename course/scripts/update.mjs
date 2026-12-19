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
import { execFileSync, spawnSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { git, showFile } from '../lib/git.mjs';
import {
	changelogSince,
	conflictHelp,
	nextStep,
	parseMergeTreeConflicts,
	prBody,
	repoFromUrl,
	SYNC_BRANCH,
	supportsMergeTree,
	TEMPLATE_REPO,
	UPDATE_BRANCH,
} from '../lib/update.mjs';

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
// What step 2 would merge into results: course-sync when it already holds all of main (an open
// PR 2, maybe with a conflict you resolved on it), otherwise main itself.
const syncRef = () => {
	const sync = `origin/${SYNC_BRANCH}`;
	const has = spawnSync('git', ['merge-base', '--is-ancestor', 'origin/main', sync], { stdio: 'ignore' });
	return has.status === 0 ? sync : 'origin/main';
};
let warnedOldGit = false;
// Predict merge conflicts between results and the incoming course commit without touching the working tree.
const detectConflicts = (resultsRef, targetRef) => {
	let ver = '';
	try {
		ver = git(['--version']);
	} catch {
		ver = '';
	}
	if (!supportsMergeTree(ver)) {
		if (!warnedOldGit) {
			warnedOldGit = true;
			console.log('Note: git 2.38+ is needed to pre-check merge conflicts; skipping conflict check.');
		}
		return [];
	}
	const r = spawnSync('git', ['merge-tree', '--write-tree', '-z', resultsRef, targetRef], {
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'pipe'],
	});
	if (r.status === 0) return [];
	if (r.status === 1) return parseMergeTreeConflicts(r.stdout);
	console.log(
		`Note: could not pre-check merge conflicts (${r.stderr?.trim() || r.error?.message || `exit ${r.status}`}).`,
	);
	return [];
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
	const incomingRef = notInMain > 0 ? 'upstream/main' : syncRef();
	if (notInMain === 0) {
		console.log('\n✔ Your main has every course change.');
		if (notInResults > 0) {
			console.log(
				`  ${notInResults} commit(s) of your main are not in ${results} yet: run \`npm run update\` for step 2.`,
			);
			const conflicts = detectConflicts(`origin/${results}`, incomingRef);
			if (conflicts.length) {
				console.log(
					`\n⚠ Step 2 (${SYNC_BRANCH} -> ${results}) will conflict in:\n${conflicts.map((f) => `  - ${f}`).join('\n')}`,
				);
			}
		}
		process.exit(0);
	}
	console.log(`\n${notInMain} new commit(s) in the template. The pull requests behind them:\n`);
	console.log(git(['--no-pager', 'log', '--oneline', '--first-parent', 'origin/main..upstream/main']));
	const notes = changelogSince(showFile('upstream/main', 'CHANGELOG.md'), mine);
	if (notes) console.log(`\nWhat changed (CHANGELOG.md):\n\n${notes}`);
	console.log(`\nFiles:\n\n${git(['--no-pager', 'diff', '--stat', 'origin/main', 'upstream/main'])}`);
	const conflicts = detectConflicts(`origin/${results}`, incomingRef);
	if (conflicts.length) {
		console.log(
			`\n⚠ Step 2 (${SYNC_BRANCH} -> ${results}) will conflict in:\n${conflicts.map((f) => `  - ${f}`).join('\n')}`,
		);
	}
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
		[
			'pr',
			'list',
			'--repo',
			copy,
			'--base',
			base,
			'--head',
			head,
			'--state',
			'open',
			'--json',
			'url',
			'--jq',
			'.[0].url // ""',
		],
		{ encoding: 'utf8' },
	).trim() || null;
// Point the temporary branch on GitHub at `ref`. When no PR is open yet, force-update it so
// a previous branch that merged `results` (to resolve a conflict) can be reused cleanly.
// When a PR is already open, keep any conflict-resolution merge commit already on it.
// Returns the ref the branch on GitHub now points at.
const pushBranch = (ref, branch, { isOpen = false } = {}) => {
	if (isOpen) {
		const check = spawnSync('git', ['merge-base', '--is-ancestor', ref, `origin/${branch}`], { stdio: 'ignore' });
		if (check.status === 0) return `origin/${branch}`;
	}
	try {
		const args = ['push', '--quiet', ...(isOpen ? [] : ['--force']), 'origin', `${ref}:refs/heads/${branch}`];
		git(args);
	} catch (err) {
		fail(
			`Could not push ${branch}: ${err.stderr?.trim() || err.message}\n` +
				`If an old ${branch} branch on GitHub is not part of the course history, delete it on GitHub and run npm run update again.`,
		);
	}
	return ref;
};
const createPr = (base, head, title, summary, opts) =>
	execFileSync(
		'gh',
		['pr', 'create', '--repo', copy, '--base', base, '--head', head, '--title', title, '--body', prBody(summary, opts)],
		{
			encoding: 'utf8',
		},
	).trim();

const next = nextStep({
	notInMain,
	notInResults,
	pr1: notInMain > 0 ? openPr('main', UPDATE_BRANCH) : null,
	pr2: notInMain === 0 && notInResults > 0 ? openPr(results, SYNC_BRANCH) : null,
});

if (next.step === 1) {
	pushBranch('upstream/main', UPDATE_BRANCH, { isOpen: Boolean(next.url) });
	const url =
		next.url ??
		createPr('main', UPDATE_BRANCH, '[course] Course update', `Course update to ${version('upstream/main')}.`);
	console.log(
		`Step 1 of 2: the course update for your main.\n\n${next.url ? '✔ Already open (now up to date with the template)' : '✔ Opened'}: ${url}`,
	);
	console.log('\nWait for its checks, merge it on GitHub, then run `npm run update` again for step 2.');
} else if (next.step === 2) {
	// Predict from what course-sync holds after the push, so a conflict already resolved on an
	// open PR 2 is not reported again.
	const synced = pushBranch('origin/main', SYNC_BRANCH, { isOpen: Boolean(next.url) });
	const conflicts = detectConflicts(`origin/${results}`, synced);
	const url =
		next.url ??
		createPr(
			results,
			SYNC_BRANCH,
			'[course] Sync course updates',
			`Bring course ${version('origin/main')} from main into ${results}.`,
			{
				conflicts,
				resultsBranch: results,
			},
		);
	console.log(
		`Step 2 of 2: bring your updated main into ${results}.\n\n${next.url ? '✔ Already open (now up to date with your main)' : '✔ Opened'}: ${url}`,
	);
	if (conflicts.length) {
		console.log(`\n⚠ Conflict predicted:\n\n${conflictHelp(conflicts, { resultsBranch: results })}`);
	}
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
