// Which actions each task's workflow needs, for the `no-extra-actions` hygiene rule.
//
// workflow file -> job id -> action names. `*` stands for the jobs whose ids the task leaves
// to the learner. The list follows the task text in modules/*/README.md: an action is here
// when the task names it, or when the text allows it as another way to do the same thing.
// When you change a task or add one, change this list and the text together.
import { jobs, steps } from './workflows.mjs';

const CHECKOUT = 'actions/checkout';
// Allowed in every job that runs `node` or `npm`, also when the task does not ask for it:
// choosing the Node.js version yourself is a good habit (module 04). Not in m01-hello, which
// prints the preinstalled version, nor in module 07, where `node-project` installs Node.js.
const NODE = 'actions/setup-node';
const SCRIPT = 'actions/github-script';
const UPLOAD = 'actions/upload-artifact';
const DOWNLOAD = 'actions/download-artifact';
const APP_TOKEN = 'actions/create-github-app-token';

export const TASK_ACTIONS = {
	'm01-hello.yml': { hello: [] },
	'm01-manual.yml': { deploy: [] },
	'm01-pipeline.yml': { lint: [CHECKOUT, NODE], test: [CHECKOUT, NODE] },
	'm02-conditions.yml': { report: [] },
	// Before 1.6.2 `report` was called `use`; the 02.2 check accepts both ids.
	'm02-outputs.yml': { prepare: [CHECKOUT, NODE], report: [], use: [] },
	'm02-matrix.yml': { test: [CHECKOUT, NODE] },
	'm03-token.yml': { comment: [] },
	'm03-greet.yml': { greet: [SCRIPT] },
	'm03-pr-tests.yml': { '*': [CHECKOUT, NODE, UPLOAD] },
	'm03-pr-comment.yml': { '*': [DOWNLOAD, SCRIPT] },
	'm04-node.yml': { build: [CHECKOUT, NODE] },
	'm04-todos.yml': { '*': [CHECKOUT, NODE] },
	'm04-test.yml': { test: [CHECKOUT, NODE, UPLOAD] },
	'm05-payload.yml': { '*': [CHECKOUT, NODE] },
	'm05-files.yml': { '*': [CHECKOUT, NODE] },
	'm05-description.yml': { '*': [CHECKOUT, NODE] },
	// The App token comes with 06.2; the 06.1 check itself refuses it.
	'm06-autofix.yml': { regenerate: [CHECKOUT, NODE, APP_TOKEN] },
	'm06-race.yml': { '*': [CHECKOUT, NODE] },
	'm06-merged.yml': { record: [CHECKOUT, NODE, APP_TOKEN] },
	'm07-composite.yml': { test: [CHECKOUT] },
	'm07-node-test.yml': { '*': [CHECKOUT] },
	'm07-ci.yml': { '*': [] },
	'm07-lock.yml': { '*': [CHECKOUT, 'github/gh-actions-lock'] },
	'm08-description.yml': { '*': [CHECKOUT, NODE, SCRIPT] },
	'm08-changelog.yml': { '*': [CHECKOUT, NODE, APP_TOKEN] },
	'm08-release.yml': { release: [CHECKOUT, NODE, APP_TOKEN] },
};

// `actions/checkout@v7` -> `actions/checkout`, `github/x/sub@v1` -> `github/x/sub`.
const actionName = (uses) => uses.split('@')[0].toLowerCase();

// Steps whose action the task does not need: a list of { job, uses, needed }. Actions from this
// repository (`./`, `$/`) are the learner's own and are not judged. Returns [] for a workflow
// that belongs to no task.
export function extraActions(doc, basename) {
	const byJob = TASK_ACTIONS[basename];
	if (!byJob) return [];
	// A job the task does not know may use whatever the task's other jobs may.
	const anyJob = byJob['*'] ?? [...new Set(Object.values(byJob).flat())];
	return jobs(doc).flatMap((job) => {
		const needed = Object.hasOwn(byJob, job.id) ? byJob[job.id] : anyJob;
		return steps(job)
			.map((step) => (typeof step?.uses === 'string' ? step.uses.trim() : ''))
			.filter((uses) => uses && !/^[.$]\//.test(uses) && !needed.includes(actionName(uses)))
			.map((uses) => ({ job: job.id, uses, needed }));
	});
}
