// Checks for task 03.4 "Protect results with a ruleset".
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { githubClient } from '../lib/github.mjs';
import { runtime } from './helpers.mjs';

const FILE = 'modules/03-permissions-and-security/playground/ruleset.json';
const load = () => {
	let data;
	try {
		data = JSON.parse(readFileSync(FILE, 'utf8'));
	} catch (err) {
		assert.fail(`${FILE}: ${err.code === 'ENOENT' ? 'not found. Export your ruleset into it.' : err.message}`);
	}
	return data;
};
const rule = (rules, type) => rules.find((r) => r.type === type);

test('the exported ruleset targets results and is active', () => {
	const r = load();
	assert.equal(r.target, 'branch', 'export a **branch** ruleset (`"target": "branch"`)');
	assert.equal(r.enforcement, 'active', 'enforcement must be `active` (not evaluate or disabled)');
	const include = r.conditions?.ref_name?.include ?? [];
	assert.ok(include.includes('refs/heads/results') || include.includes('~DEFAULT_BRANCH'), 'target the `results` branch');
});

test('it requires PRs and a green course-check, and blocks force pushes and deletion', () => {
	const rules = load().rules ?? [];
	assert.ok(rule(rules, 'deletion'), 'add "Restrict deletions"');
	assert.ok(rule(rules, 'non_fast_forward'), 'add "Block force pushes"');
	const prRule = rule(rules, 'pull_request');
	assert.ok(prRule, 'add "Require a pull request before merging"');
	assert.equal(prRule.parameters?.required_approving_review_count, 0, 'required approvals: 0 (you cannot approve your own PR)');
	const checks = rule(rules, 'required_status_checks')?.parameters?.required_status_checks ?? [];
	assert.ok(checks.some((c) => c.context === 'course-check'), 'require the `course-check` status check');
});

test('the progress bot can still push, through your GitHub App', () => {
	const actors = load().bypass_actors ?? [];
	assert.ok(actors.some((a) => a.actor_type === 'Integration'), 'add your course bot GitHub App to the bypass list');
});

test('the course bot App is configured for the progress workflow', runtime, () => {
	assert.equal(process.env.HAS_BOT_CLIENT_ID, 'true', 'add the repository variable COURSE_BOT_CLIENT_ID (the App\'s Client ID)');
	assert.equal(process.env.HAS_BOT_PRIVATE_KEY, 'true', 'add the repository secret COURSE_BOT_PRIVATE_KEY (the App\'s private key)');
});

test('the ruleset is live on results', runtime, async () => {
	const rules = await githubClient().request('/{repo}/rules/branches/results');
	const types = rules.map((r) => r.type);
	for (const t of ['deletion', 'non_fast_forward', 'pull_request', 'required_status_checks']) {
		assert.ok(types.includes(t), `rule "${t}" is not active on results yet`);
	}
});
