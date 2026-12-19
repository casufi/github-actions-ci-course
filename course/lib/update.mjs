// Course updates in a learner's copy: what is new in the template, and which step comes next.
// The command around it is course/scripts/update.mjs (npm run update:check, npm run update).
// Everything here is pure, so the decisions can be tested without git or GitHub.

export const TEMPLATE_REPO = 'casufi/github-actions-ci-course';
export const UPDATE_BRANCH = 'course-update'; // step 1: upstream/main -> PR into your main
export const SYNC_BRANCH = 'course-sync'; // step 2: your main -> PR into your results

// "owner/name" from a GitHub remote URL (https or ssh), or null.
export function repoFromUrl(url) {
	const m = String(url ?? '')
		.trim()
		.match(/github\.com[:/]+([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i);
	return m ? `${m[1]}/${m[2]}` : null;
}

// -1, 0 or 1 for two "x.y.z" versions; anything unparsable sorts first.
export function compareVersions(a, b) {
	const parse = (v) => (/^\d+\.\d+\.\d+$/.test(String(v)) ? String(v).split('.').map(Number) : [-1, -1, -1]);
	const x = parse(a);
	const y = parse(b);
	for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
	return 0;
}

// The CHANGELOG.md sections of versions newer than `since`, newest first, as Markdown.
export function changelogSince(text, since) {
	const sections = [];
	let current = null;
	for (const line of String(text ?? '')
		.replace(/\r\n/g, '\n')
		.split('\n')) {
		const h = line.match(/^## \[(\d+\.\d+\.\d+)\]/);
		if (h) {
			current = { version: h[1], lines: [line] };
			sections.push(current);
		} else if (/^## /.test(line)) {
			current = null; // [Unreleased] and anything else that is not a version
		} else if (current) {
			current.lines.push(line);
		}
	}
	return sections
		.filter((s) => compareVersions(s.version, since) > 0)
		.map((s) => s.lines.join('\n').trimEnd())
		.join('\n\n');
}

// Which step comes next.
//   notInMain:    commits of the template's main that your main does not have yet
//   notInResults: commits of your main that your results does not have yet
//   pr1, pr2:     the URL of the open course-update / course-sync PR, or null
export function nextStep({ notInMain, notInResults, pr1 = null, pr2 = null }) {
	if (notInMain > 0) return pr1 ? { step: 1, action: 'wait', url: pr1 } : { step: 1, action: 'open' };
	if (notInResults > 0) return pr2 ? { step: 2, action: 'wait', url: pr2 } : { step: 2, action: 'open' };
	return { step: 0, action: 'done' };
}

// Parse "git version 2.53.0" (including suffixes like ".windows.1") into [major, minor, patch].
export function parseGitVersion(text) {
	const m = String(text ?? '').match(/(\d+)\.(\d+)(?:\.(\d+))?/);
	return m ? [Number(m[1]), Number(m[2]), Number(m[3] ?? 0)] : null;
}

// `git merge-tree --write-tree` was added in Git 2.38.
export function supportsMergeTree(versionText) {
	const v = parseGitVersion(versionText);
	return Boolean(v && (v[0] > 2 || (v[0] === 2 && v[1] >= 38)));
}

// Extract unique sorted conflicted paths from `git merge-tree --write-tree -z` stdout.
// Format on conflict (exit 1): <tree-oid>\0<mode> <oid> <stage>\t<path>\0...\0\0<messages>.
export function parseMergeTreeConflicts(stdout) {
	const raw = String(stdout ?? '');
	const end = raw.indexOf('\0\0');
	const info = (end >= 0 ? raw.slice(0, end) : raw).split('\0').slice(1);
	const files = new Set();
	for (const entry of info) {
		const tab = entry.indexOf('\t');
		if (tab >= 0) {
			const file = entry.slice(tab + 1);
			if (file) files.add(file);
		}
	}
	return [...files].sort();
}

// Safe instructions for resolving a sync conflict without pushing directly to the protected results branch.
export function conflictHelp(files, { syncBranch = SYNC_BRANCH, resultsBranch = 'results' } = {}) {
	const list = files.map((f) => `- \`${f}\``).join('\n');
	const checkoutCmd = `git checkout origin/${resultsBranch} -- ${files.map((f) => `"${f}"`).join(' ')}`;
	return [
		`Conflicting file(s) with \`${resultsBranch}\`:`,
		list,
		'',
		`Do not push directly to \`${resultsBranch}\` (it is protected by a ruleset). Resolve the conflict on the \`${syncBranch}\` PR instead:`,
		'',
		`1. **On GitHub:** open the \`${syncBranch}\` PR, click **Resolve conflicts**, keep the \`${resultsBranch}\` version of every conflicted file (\`PROGRESS.md\` is written by the bot there, and playground files hold your own work), mark as resolved, and commit to \`${syncBranch}\`.`,
		'2. **In a terminal:**',
		'   ```bash',
		'   git fetch origin',
		`   git switch -C ${syncBranch} origin/${syncBranch}`,
		`   git merge origin/${resultsBranch}`,
		`   ${checkoutCmd}`,
		'   git commit --no-edit',
		`   git push origin ${syncBranch}`,
		'   ```',
	].join('\n');
}

// The PR bodies have "## Summary" and "## Changelog" so the module 05/08 description checks pass.
export function prBody(summary, { conflicts = [], resultsBranch = 'results' } = {}) {
	const parts = ['## Summary', '', summary];
	if (conflicts.length) parts.push('', conflictHelp(conflicts, { resultsBranch }));
	parts.push('', '## Changelog', '', '- none');
	return parts.join('\n');
}
