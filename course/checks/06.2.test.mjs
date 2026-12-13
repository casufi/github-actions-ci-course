// Checks for task 06.2 "A loop-safe bot".
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { steps } from '../lib/workflows.mjs';
import { GENERATED, FILE, assertRunsOk, autofixJob } from './06.common.mjs';
import { pr, prCommits, prWorkflowRuns, runtime } from './helpers.mjs';
import { githubClient } from '../lib/github.mjs';

test('the bot authenticates as your GitHub App', () => {
  const { job, checkout } = autofixJob();
  const app = steps(job).find((s) => String(s.uses ?? '').startsWith('actions/create-github-app-token@'));
  assert.ok(app?.id, 'add an actions/create-github-app-token@v3 step with an `id`');
  assert.match(JSON.stringify(app.with ?? {}), /vars\.COURSE_BOT_CLIENT_ID/, 'use the course App: client-id from vars.COURSE_BOT_CLIENT_ID');
  assert.match(JSON.stringify(app.with ?? {}), /secrets\.COURSE_BOT_PRIVATE_KEY/, 'private-key from secrets.COURSE_BOT_PRIVATE_KEY');
  assert.match(String(checkout.with?.token ?? ''), new RegExp(`steps\\.${app.id}\\.outputs\\.token`), 'give checkout the App token, so `git push` uses it');
});

test('loop guards: skip runs caused by a bot, and keep CI on bot commits', () => {
  const { job, scripts } = autofixJob();
  assert.match(String(job.if ?? ''), /sender\.type\s*!=\s*'Bot'|github\.actor\s*!=|endsWith\(\s*github\.actor\s*,\s*'\[bot\]'\s*\)/, "the job `if` also skips events caused by a bot (for example `github.event.sender.type != 'Bot'`)");
  assert.doesNotMatch(scripts, /\[(skip ci|ci skip|no ci|skip actions|actions skip)\]/i, 'do not add [skip ci]: the point is that CI runs on the bot commit');
});

test('the App bot committed, and CI ran on its commit', runtime, async () => {
  assertRunsOk(await prWorkflowRuns(FILE));
  const commits = await prCommits();
  const bot = commits.filter((c) => /\[bot\]$/.test(c.name) && c.name !== 'github-actions[bot]' && c.files.includes(GENERATED));
  assert.ok(bot.length, `no commit by your App's bot (<app-slug>[bot]) that changes ${GENERATED}`);
  const last = bot.at(-1);
  const checks = await githubClient().request(`/{repo}/commits/${last.sha}/check-runs?check_name=course-check`);
  assert.ok(checks.total_count > 0, 'course-check never ran on the bot commit; App tokens should trigger workflows');
  const { head } = await pr.get();
  assert.ok(head.sha, 'PR head');
});
