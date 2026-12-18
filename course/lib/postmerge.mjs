// Post-merge proof: tasks whose work acts on the merge itself (06.4, 08.3, 08.4).
// Their bot runs at the same time as the progress bot, so the proof may land a minute later.
import { readFileSync } from 'node:fs';

// The PR whose merge started this run, from the event payload, or null.
export function triggeringPr(eventPath = process.env.GITHUB_EVENT_PATH) {
	if (!eventPath) return null;
	try {
		const event = JSON.parse(readFileSync(eventPath, 'utf8'));
		return event.pull_request?.merged ? event.pull_request.number : null;
	} catch {
		return null;
	}
}

// How long to wait for a task's proof. Only the PR that started this run waits, only if its
// check allows it (`export const waitAfterMerge = false` for proof that comes later, like a
// release), and all its tasks share one deadline, so a whole-module PR waits no longer.
export function waitBudget({ prNumber, trigger, waitAfterMerge = true, deadline, now = Date.now() }) {
	if (prNumber !== trigger || waitAfterMerge === false) return 0;
	return Math.max(0, deadline - now);
}

const sleepMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Run `check` until it is ok, or until `waitMs` has passed. Returns the last result.
export async function checkWithWait(check, { waitMs = 0, intervalMs = 20_000, sleep = sleepMs } = {}) {
	let result = await check();
	for (let waited = 0; !result.ok && waited < waitMs; waited += intervalMs) {
		await sleep(intervalMs);
		result = await check();
	}
	return result;
}
