// "CI hygiene": good habits that apply to every workflow you write.
// Each rule switches on at the module where the course teaches it, so the
// bar rises as you go. Course-owned workflows (course-*.yml) follow the same rules.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';
import { loadCourse } from './course.mjs';
import { scriptNeeds } from './shell.mjs';
import { isCourseWorkflow, jobs, readWorkflow, steps, triggers } from './workflows.mjs';

export const LOCKFILE = '.github/workflows/actions.lock';

// Remote actions a workflow uses directly: steps' `uses` that are not local (`./`, `$/`)
// or Docker images.
export function remoteUses(doc) {
	return jobs(doc)
		.flatMap((j) => steps(j))
		.map((s) => (typeof s.uses === 'string' ? s.uses.trim() : ''))
		.filter((u) => u && !u.startsWith('./') && !u.startsWith('$/') && !u.startsWith('docker://'));
}

export function readLockfile(root = process.cwd()) {
	const full = path.join(root, LOCKFILE);
	if (!existsSync(full)) return null;
	const doc = parse(readFileSync(full, 'utf8'));
	return doc && typeof doc === 'object' ? doc : {};
}

// Expressions whose value an outsider can choose: PR titles and bodies, branch names,
// commit messages, comments. Pasting them into a script is a script injection.
// `inputs.*` is included too: only people with write access can set them, but the
// habit of passing values through env should be unconditional.
export const UNTRUSTED_EXPRESSION = new RegExp(
	String.raw`\$\{\{[^}]*?(` +
		[
			String.raw`github\.head_ref`,
			String.raw`github\.event\.(issue|pull_request|discussion)\.(title|body)`,
			String.raw`github\.event\.pull_request\.head\.(ref|label|repo\.default_branch)`,
			String.raw`github\.event\.(comment|review|review_comment)\.body`,
			String.raw`github\.event\.(pages|commits)`,
			String.raw`github\.event\.head_commit\.(message|author)`,
			String.raw`github\.event\.workflow_run\.(head_branch|head_commit|display_title)`,
			String.raw`inputs\.`,
		].join('|') +
		String.raw`)[^}]*\}\}`,
);

const PRIVILEGED_EVENTS = ['pull_request_target', 'workflow_run'];
const UNTRUSTED_REF = /github\.event\.pull_request\.head|github\.head_ref|github\.event\.workflow_run\.head|refs\/pull\//;

// Actions that never touch the repository's files. Any other action might.
const FILELESS_ACTIONS = /^actions\/(download-artifact|create-github-app-token)@/;

// What a step may need from the steps before it: { files, node }, see lib/shell.mjs.
function stepNeeds(step, job, doc) {
	const text = JSON.stringify(step);
	const uses = String(step.uses ?? '');
	if (/\bhashFiles\s*\(/i.test(text)) return { files: true, node: true };
	if (uses.startsWith('actions/checkout@')) return { files: false, node: false };
	if (uses.startsWith('actions/setup-node@')) {
		const files = ['node-version-file', 'cache', 'cache-dependency-path'].some((k) => step.with?.[k]);
		return { files, node: false };
	}
	if (FILELESS_ACTIONS.test(uses)) return { files: false, node: false };
	if (typeof step.run !== 'string') return { files: true, node: true };
	const defaults = { ...doc.defaults?.run, ...job.defaults?.run };
	const shell = step.shell ?? defaults.shell ?? 'bash';
	if (step['working-directory'] || defaults['working-directory'] || !/^(ba)?sh$/.test(shell)) {
		return { files: true, node: true };
	}
	const ghKnowsRepo = [doc.env, job.env, step.env].some((env) => env?.GH_REPO);
	return scriptNeeds(step.run, { ghKnowsRepo });
}

export const RULES = [
	{
		id: 'workflow-name',
		since: '01',
		docs: 'https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#name',
		description: 'Every workflow has a `name`, so runs are easy to find in the Actions tab.',
		check(doc) {
			return typeof doc.name === 'string' && doc.name.trim() !== '' ? [] : ['missing a top-level `name`'];
		},
	},
	{
		id: 'job-timeout',
		since: '01',
		docs: 'https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idtimeout-minutes',
		description:
			'Every job sets `timeout-minutes` (60 or less). The default is 360 minutes, so a hung job silently burns runner time.',
		check(doc) {
			const problems = [];
			for (const job of jobs(doc)) {
				// Jobs that call a reusable workflow (`uses:`) cannot set timeout-minutes.
				if (job.uses) continue;
				const t = job['timeout-minutes'];
				if (t === undefined) problems.push(`job "${job.id}" has no \`timeout-minutes\``);
				else if (typeof t === 'number' && (t < 1 || t > 60)) {
					problems.push(`job "${job.id}" has \`timeout-minutes: ${t}\` (use 1 to 60)`);
				}
			}
			return problems;
		},
	},
	{
		id: 'no-unused-actions',
		since: '01',
		docs: 'https://github.com/casufi/github-actions-ci-course/blob/main/modules/01-workflow-basics/README.md#when-a-job-needs-actionscheckout',
		description:
			'No job has an `actions/checkout` or `actions/setup-node` step that nothing after it uses. The rule reports only clear cases: when a later step might need the files or Node.js, it stays silent.',
		check(doc) {
			const problems = [];
			for (const job of jobs(doc)) {
				const all = steps(job);
				all.forEach((step, i) => {
					const uses = String(step.uses ?? '');
					const kind = /^actions\/(checkout|setup-node)@/.exec(uses)?.[1];
					if (!kind) return;
					// Its outputs (`steps.<id>.outputs.*`) are a use too.
					if (step.id && new RegExp(`steps(\\.${step.id}\\b|\\[|\\))`).test(JSON.stringify(job))) return;
					const later = all.slice(i + 1).map((s) => stepNeeds(s, job, doc));
					if (kind === 'checkout' && !later.some((n) => n.files)) {
						problems.push(
							`job "${job.id}" does not need \`${uses}\`: no later step reads or runs a file from the repository. Delete the step (module 01, "When a job needs \`actions/checkout\`")`,
						);
					}
					if (kind === 'setup-node' && !later.some((n) => n.node)) {
						problems.push(
							`job "${job.id}" does not need \`${uses}\`: no later step runs \`node\`, \`npm\` or a tool that needs Node.js. Delete the step (module 01, "Actions: \`uses\` and \`with\`")`,
						);
					}
				});
			}
			return problems;
		},
	},
	{
		id: 'explicit-permissions',
		since: '03',
		docs: 'https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#permissions',
		description:
			'Every workflow sets top-level `permissions` with read access at most (`{}`, `read-all` or `read`/`none` scopes). Jobs that need to write ask for it themselves.',
		check(doc) {
			const p = doc.permissions;
			if (p === undefined) return ['missing top-level `permissions` (start with `contents: read`)'];
			if (p === 'read-all' || (p && typeof p === 'object' && Object.keys(p).length === 0)) return [];
			if (p === 'write-all') return ['top-level `permissions: write-all`: grant write scopes per job instead'];
			if (typeof p !== 'object') return [`unexpected top-level permissions value "${p}"`];
			return Object.entries(p)
				.filter(([, v]) => v === 'write')
				.map(([k]) => `top-level \`${k}: write\`: move write scopes to the job that needs them`);
		},
	},
	{
		id: 'no-untrusted-in-run',
		since: '03',
		docs: 'https://docs.github.com/en/actions/reference/security/secure-use#good-practices-for-mitigating-script-injection-attacks',
		description:
			'No untrusted expression (PR title/body, branch name, commit message, comment, `inputs.*`) is pasted into a `run` script or a `github-script` `script`. Pass it through `env`.',
		check(doc) {
			const problems = [];
			for (const job of jobs(doc)) {
				steps(job).forEach((step, i) => {
					const code = [step.run, step.with?.script].filter((x) => typeof x === 'string').join('\n');
					const m = UNTRUSTED_EXPRESSION.exec(code);
					if (m) problems.push(`job "${job.id}", step ${step.name ?? step.id ?? i + 1}: \`${m[0]}\` inside a script`);
				});
			}
			return problems;
		},
	},
	{
		id: 'no-pwn-request',
		since: '03',
		docs: 'https://docs.github.com/en/actions/reference/security/secure-use#mitigating-the-risks-of-untrusted-code-checkout',
		description:
			'Workflows on `pull_request_target` or `workflow_run` never check out the pull request\'s code.',
		check(doc) {
			const on = triggers(doc);
			if (!PRIVILEGED_EVENTS.some((e) => e in on)) return [];
			const problems = [];
			for (const job of jobs(doc)) {
				for (const step of steps(job)) {
					if (!String(step.uses ?? '').startsWith('actions/checkout@')) continue;
					if (UNTRUSTED_REF.test(String(step.with?.ref ?? ''))) {
						problems.push(`job "${job.id}" checks out untrusted code (\`ref: ${step.with.ref}\`) in a privileged workflow`);
					}
					if (step.with?.['allow-unsafe-pr-checkout'] === true) {
						problems.push(`job "${job.id}" sets \`allow-unsafe-pr-checkout: true\``);
					}
				}
			}
			return problems;
		},
	},
	{
		id: 'npm-ci',
		since: '04',
		docs: 'https://docs.npmjs.com/cli/commands/npm-ci',
		description: 'Install dependencies with `npm ci`, never `npm install`: CI must use exactly the versions in package-lock.json.',
		check(doc) {
			const problems = [];
			for (const job of jobs(doc)) {
				for (const step of steps(job)) {
					if (typeof step.run !== 'string') continue;
					for (const line of step.run.split('\n')) {
						if (/\bnpm\s+(install|i|add)\b/.test(line) && !/\s(-g|--global)\b/.test(line)) {
							problems.push(`job "${job.id}": \`${line.trim()}\` (use \`npm ci\`)`);
						}
					}
				}
			}
			return problems;
		},
	},
	{
		id: 'setup-node-version',
		since: '04',
		docs: 'https://github.com/actions/setup-node#usage',
		description: 'Every `actions/setup-node` step says which Node.js to install (`node-version` or `node-version-file`), instead of whatever the runner happens to have.',
		check(doc) {
			const problems = [];
			for (const job of jobs(doc)) {
				for (const step of steps(job)) {
					if (!String(step.uses ?? '').startsWith('actions/setup-node@')) continue;
					if (!step.with?.['node-version'] && !step.with?.['node-version-file']) {
						problems.push(`job "${job.id}": setup-node without \`node-version\` or \`node-version-file\``);
					}
				}
			}
			return problems;
		},
	},
	{
		id: 'push-needs-concurrency',
		since: '06',
		docs: 'https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency',
		description: 'A job that runs `git push` is in a `concurrency` group (job or workflow level), so two runs never race for the same branch unplanned.',
		check(doc) {
			const problems = [];
			for (const job of jobs(doc)) {
				const pushes = steps(job).some((s) => typeof s.run === 'string' && /\bgit\s+push\b|push-with-retry/.test(s.run));
				if (pushes && !job.concurrency && !doc.concurrency) problems.push(`job "${job.id}" pushes but has no \`concurrency\``);
			}
			return problems;
		},
	},
	{
		id: 'workflow-locked',
		since: '08',
		docs: 'https://docs.github.com/en/actions/concepts/security/workflow-dependency-lockfiles',
		description:
			'Every one of your workflows is onboarded to `.github/workflows/actions.lock` with all its `uses:` (run `gh actions-lock` on your files after adding a workflow or changing any `uses:`).',
		check(doc, { file, root }) {
			// Course workflows are not onboarded: they belong to the course, and a course
			// update must not break your lockfile.
			if (isCourseWorkflow(file)) return [];
			const uses = remoteUses(doc);
			let lock;
			try {
				lock = readLockfile(root);
			} catch (err) {
				return [`${LOCKFILE} is not valid YAML: ${err.message}`];
			}
			if (!lock) return [`${LOCKFILE} does not exist: run \`gh actions-lock .github/workflows/m*.yml\``];
			const listed = lock.workflows?.[file];
			if (!Array.isArray(listed)) return [`not onboarded to ${LOCKFILE}: run \`gh actions-lock ${file}\``];
			return uses
				.filter((u) => !listed.includes(u) || !lock.dependencies?.[u]?.commit)
				.map((u) => `\`${u}\` has no lockfile entry: run \`gh actions-lock ${file}\``);
		},
	},
];

// Has a learner on module `moduleId` reached module `since`? By position in course.json, so
// a replacement module listed right after the module it replaces gets that module's rules
// (docs/changing-the-course.md). Ids not in the course (tests) compare as text.
let courseOrder;
export function moduleReached(moduleId, since, order = (courseOrder ??= loadCourse().modules.map((m) => m.id))) {
	const [at, from] = [order.indexOf(moduleId), order.indexOf(since)];
	return at >= 0 && from >= 0 ? from <= at : since <= moduleId;
}

export function activeRules(moduleId, order) {
	return RULES.filter((r) => moduleReached(moduleId, r.since, order));
}

// Returns a list of { file, rule, message } for every violation.
export function checkHygiene(files, moduleId, { root = process.cwd(), includeCourse = false, order } = {}) {
	const findings = [];
	for (const file of files) {
		if (!includeCourse && isCourseWorkflow(file)) continue;
		let doc;
		try {
			doc = readWorkflow(file, root);
		} catch (err) {
			findings.push({ file, rule: 'yaml', message: `not valid YAML: ${err.message}` });
			continue;
		}
		if (!doc) continue;
		for (const rule of activeRules(moduleId, order)) {
			for (const message of rule.check(doc, { file, root })) findings.push({ file, rule: rule.id, message });
		}
	}
	return findings;
}
