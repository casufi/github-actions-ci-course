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
