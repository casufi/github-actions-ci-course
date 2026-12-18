// Rebuild PROGRESS.md from scratch: every merged PR into `results` whose course-check passed,
// replayed in merge order. A [NN.quiz] PR is scored from its answers file and the current
// question bank; the best score of the module's current attempt counts. Old self-assessed
// scores in progress/selftests.json still count for modules with no quiz PR.
// A [NN.reset] PR sends module NN's tasks back to To do; the tasks then count again from
// their next passing PR, and the earlier attempt is listed under "Redone modules".
//
// It recomputes everything on each run instead of "adding one task". That makes the bot
// idempotent: a skipped, cancelled or repeated run can never corrupt your progress.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { summary } from '../lib/actions.mjs';
import { loadCourse, parsePrTitle, prTasks } from '../lib/course.mjs';
import { githubClient } from '../lib/github.mjs';
import { SELFTESTS_FILE } from '../lib/integrity.mjs';
import { checkWithWait, triggeringPr, waitBudget } from '../lib/postmerge.mjs';
import { renderProgress } from '../lib/progress.mjs';
import { answersFile, loadBank, scoreAnswers } from '../lib/quiz.mjs';
import { createLedger, ledgerAction, scoreModules } from '../lib/reset.mjs';

const course = loadCourse();
const gh = githubClient();

const ledger = createLedger(course);
const { completed, pending } = ledger;
const skipped = [];

// A quiz PR's answers, read from the PR's own commit (results may have changed since).
async function quizScore(module, pr) {
	const bank = loadBank(module);
	if (!bank) return null;
	try {
		const file = await gh.request(`/{repo}/contents/${answersFile(module)}?ref=${pr.head.sha}`);
		const data = JSON.parse(Buffer.from(file.content, 'base64').toString('utf8'));
		return scoreAnswers(bank, data.answers ?? {}, course.quizMaxScore).score;
	} catch (err) {
		skipped.push(`#${pr.number} (${module}.quiz): could not read its answers: ${err.message}`);
		return null;
	}
}

// Some tasks (bots that act after a merge) can only be proven after the merge.
// course/checks/<task>.post.mjs exports `verify({ gh, pr })` -> { ok, reason }.
// The learner's bot runs at the same time as this one, so for the PR that started this run
// we wait for its proof a few minutes (POST_MERGE_WAIT_SECONDS, default 240, for all its tasks together).
const trigger = triggeringPr();
const deadline = Date.now() + Number(process.env.POST_MERGE_WAIT_SECONDS ?? 240) * 1000;
async function postMerge(task, pr) {
	const file = `course/checks/${task}.post.mjs`;
	if (!existsSync(file)) return { ok: true };
	const { default: verify, waitAfterMerge } = await import(pathToFileURL(file).href);
	const check = async () => {
		try {
			return await verify({ gh, pr });
		} catch (err) {
			return { ok: false, reason: `post-merge check failed: ${err.message}` };
		}
	};
	return checkWithWait(check, { waitMs: waitBudget({ prNumber: pr.number, trigger, waitAfterMerge, deadline }) });
}
const merged = (await gh.mergedPulls(course.resultsBranch)).sort((a, b) => a.merged_at.localeCompare(b.merged_at));
for (const pr of merged) {
	const parsed = parsePrTitle(pr.title, course);
	const info = { pr: pr.number, date: pr.merged_at.slice(0, 10) };
	const action = ledgerAction(parsed);
	if (action === 'reset') {
		const check = await gh.latestCheckRun(pr.head.sha, course.checkName);
		if (check?.conclusion !== 'success') {
			skipped.push(`#${pr.number} (${parsed.module}.reset): ${course.checkName} was ${check?.conclusion ?? 'missing'}`);
			continue;
		}
		ledger.reset(scoreModules(course, parsed.module), info);
		continue;
	}
	if (action === 'quiz') {
		const check = await gh.latestCheckRun(pr.head.sha, course.checkName);
		if (check?.conclusion !== 'success') {
			skipped.push(`#${pr.number} (${parsed.module}.quiz): ${course.checkName} was ${check?.conclusion ?? 'missing'}`);
			continue;
		}
		const score = await quizScore(parsed.module, pr);
		if (score !== null) ledger.quiz(parsed.module, score, info);
		continue;
	}
	if (action !== 'task') continue;
	// One PR can be for several tasks ([01.1, 01.2] or [01]); each counts on its own.
	const todo = prTasks(parsed).filter((task) => !ledger.isDone(task));
	if (!todo.length) continue;
	const check = await gh.latestCheckRun(pr.head.sha, course.checkName);
	if (check?.conclusion !== 'success') {
		skipped.push(`#${pr.number} (${todo.join(', ')}): ${course.checkName} was ${check?.conclusion ?? 'missing'}`);
		continue;
	}
	for (const task of todo) {
		const post = await postMerge(task, pr);
		if (!post.ok) {
			ledger.pend(task, { ...info, reason: post.reason });
			continue;
		}
		ledger.complete(task, info);
	}
}

let legacy = {};
try {
	legacy = JSON.parse(readFileSync(SELFTESTS_FILE, 'utf8'));
} catch {
	// No old self-assessed scores.
}
const quiz = {};
for (const m of course.modules) {
	if (ledger.quizzes[m.id]) quiz[m.id] = ledger.quizzes[m.id].score;
	else if (Number.isInteger(legacy[m.id])) quiz[m.id] = legacy[m.id];
}

const markdown = renderProgress(course, completed, quiz, {
	pending,
	history: ledger.history,
	attempts: ledger.attempts,
	quizInfo: ledger.quizzes,
});
writeFileSync('PROGRESS.md', markdown);

summary(
	[
		`### Progress rebuilt`,
		`Completed tasks: ${Object.keys(completed).join(', ') || 'none'}`,
		`Quizzes: ${Object.entries(ledger.quizzes).map(([m, q]) => `${m} ${q.score}/${course.quizMaxScore}`).join(', ') || 'none'}`,
		Object.keys(pending).length ? `Waiting for post-merge proof: ${Object.keys(pending).join(', ')}` : '',
		ledger.history.length ? `Resets: ${ledger.history.map((h) => `${h.module} by #${h.endedBy.pr}`).join(', ')}` : '',
		skipped.length ? `\nNot counted (merged without a passing check):\n${skipped.map((s) => `- ${s}`).join('\n')}` : '',
	].join('\n'),
);
