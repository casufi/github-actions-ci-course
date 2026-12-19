// File ownership rules: every path belongs to one side, so syncing `main` -> `results`
// never creates a merge conflict (docs/changing-the-course.md).
//
// Priority order matters: `course` is checked before `seed`, so `modules/*/playground/README.md`
// is a course file while the rest of `playground/` (including `NOTES.md`) is seed.

export const CLASSES = ['course', 'generated', 'seed', 'student'];

const SEMVER_RE = /^\d+\.\d+\.\d+$/;

export function matchPattern(pattern, file) {
	const re = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*\*\/|\/\*\*|\*\*|\*/g, (tok) => {
		if (tok === '**/') return '(?:.*/)?';
		if (tok === '/**') return '/.+';
		if (tok === '**') return '.*';
		return '[^/]+';
	});
	return new RegExp(`^${re}$`).test(file);
}

// An example path that `pattern` matches: each `**` becomes `x/y` and each `*` becomes `x`.
export function samplePath(pattern) {
	return pattern.replace(/\*\*/g, 'x/y').replace(/\*/g, 'x');
}

export function classifyPath(file, ownership) {
	if (!ownership || typeof ownership !== 'object') return null;
	for (const cls of CLASSES) {
		const patterns = ownership[cls];
		if (Array.isArray(patterns) && patterns.some((p) => matchPattern(p, file))) return cls;
	}
	return null;
}

// Body of the "## [<version>]" section in CHANGELOG.md up to the next "## " heading.
export function changelogVersionSection(changelog, version) {
	const escaped = String(version).replace(/\./g, '\\.');
	const startRe = new RegExp(`^## \\[${escaped}\\](?:\\s|$)`);
	const lines = String(changelog ?? '')
		.replace(/\r\n/g, '\n')
		.split('\n');
	let inside = false;
	const out = [];
	for (const line of lines) {
		if (startRe.test(line)) {
			inside = true;
			continue;
		}
		if (inside && /^## /.test(line)) break;
		if (inside) out.push(line);
	}
	return out.join('\n').trim();
}

export function validateOwnership(course) {
	if (course.ownership === undefined && course.seedUpdates === undefined) return [];
	const errors = [];
	const ownership = course.ownership;
	if (!ownership || typeof ownership !== 'object' || Array.isArray(ownership)) {
		return ['"ownership" must be an object with pattern arrays for course, generated, seed and student.'];
	}
	for (const cls of CLASSES) {
		const patterns = ownership[cls];
		if (!Array.isArray(patterns) || !patterns.length || patterns.some((p) => typeof p !== 'string' || !p.trim())) {
			errors.push(`ownership.${cls} must be a non-empty array of pattern strings.`);
		}
	}
	if (course.seedUpdates !== undefined) {
		if (!Array.isArray(course.seedUpdates)) {
			errors.push('"seedUpdates" must be an array.');
		} else {
			for (const [i, entry] of course.seedUpdates.entries()) {
				const at = `seedUpdates[${i}]`;
				if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
					errors.push(`${at} must be an object with path, version and reason.`);
					continue;
				}
				if (typeof entry.path !== 'string' || !entry.path.trim()) {
					errors.push(`${at}.path must be a non-empty string.`);
				} else if (classifyPath(entry.path, ownership) !== 'seed') {
					errors.push(`${at}.path "${entry.path}" does not classify as "seed".`);
				}
				if (typeof entry.version !== 'string' || !SEMVER_RE.test(entry.version)) {
					errors.push(`${at}.version must look like 1.2.3, got ${JSON.stringify(entry.version)}.`);
				}
				if (typeof entry.reason !== 'string' || !entry.reason.trim()) {
					errors.push(`${at}.reason must be a non-empty string.`);
				}
			}
		}
	}
	return errors;
}

// Check tracked paths and git diff changes against the ownership rules.
// `generated` immutability turns on once `baseCourse.ownership` exists, so the PR that
// introduces ownership (1.6.0) can replace the initial PROGRESS.md stub cleanly.
// A change is checked against the base classes as well as the head classes, so a PR cannot
// loosen a rule for a path and use the looser rule in the same PR. Moving a tracked path out of
// `generated` or `seed` is reported too: learners' copies already treat it as theirs.
export function checkOwnership({ baseCourse = null, headCourse, headPaths = [], changes = [], changelog = '' }) {
	const errors = [];
	const breaking = [];
	const ownership = headCourse?.ownership;
	if (!ownership) return { errors, breaking };
	const baseOwnership = baseCourse?.ownership ?? null;
	const classesOf = (file) => {
		const found = [classifyPath(file, ownership)];
		if (baseOwnership) found.push(classifyPath(file, baseOwnership));
		return [...new Set(found)];
	};

	const reported = new Set();
	const addError = (msg) => {
		if (!reported.has(msg)) {
			reported.add(msg);
			errors.push(msg);
		}
	};

	const studentInHead = new Set();
	for (const file of headPaths) {
		const classes = classesOf(file);
		if (classes.includes('student')) {
			studentInHead.add(file);
			addError(`${file}: student-owned path must never exist in main.`);
		} else if (classifyPath(file, ownership) === null) {
			addError(`${file}: does not match any ownership class in course.json.`);
		}
	}

	if (baseOwnership) {
		// Student paths are never tracked in main, so check the patterns themselves: an example
		// path for every base pattern must keep its class.
		for (const cls of ['generated', 'seed', 'student']) {
			for (const pattern of baseOwnership[cls] ?? []) {
				const sample = samplePath(pattern);
				if (classifyPath(sample, baseOwnership) !== cls) continue;
				const now = classifyPath(sample, ownership);
				if (now !== cls) {
					addError(
						`ownership.${cls}: "${pattern}" no longer classifies as "${cls}" (${sample} is now "${now ?? 'no class'}"). A path keeps its owner once published.`,
					);
				}
			}
		}
		const tracked = new Set([...headPaths, ...changes.map((c) => c.path)]);
		for (const file of tracked) {
			const before = classifyPath(file, baseOwnership);
			const after = classifyPath(file, ownership);
			if (before && before !== after && ['generated', 'seed', 'student'].includes(before)) {
				addError(
					`${file}: course.json ownership moves it from "${before}" to "${after ?? 'no class'}". A path keeps its owner once published; add a new path instead.`,
				);
			}
		}
	}

	const enforceGenerated = Boolean(baseCourse?.ownership);
	const section = changelogVersionSection(changelog, headCourse.version);
	const seedUpdates = Array.isArray(headCourse.seedUpdates) ? headCourse.seedUpdates : [];

	for (const { status, path: file } of changes) {
		const classes = classesOf(file);
		if (classes.includes('student')) {
			if (status !== 'D' && !studentInHead.has(file)) addError(`${file}: student-owned path must never exist in main.`);
		} else if (classes.includes('generated')) {
			if (!enforceGenerated) continue;
			const verb = status === 'D' ? 'deleted' : status === 'A' ? 'added' : 'modified';
			addError(`${file}: generated stub was ${verb}. Generated paths are frozen in main and maintained on results.`);
		} else if (classes.includes('seed') && (status === 'M' || status === 'D')) {
			const verb = status === 'D' ? 'deleted' : 'modified';
			const entry = seedUpdates.find(
				(e) =>
					e &&
					e.path === file &&
					e.version === headCourse.version &&
					typeof e.reason === 'string' &&
					e.reason.trim() !== '',
			);
			if (!entry) {
				addError(
					`${file}: seed file was ${verb}; add a seedUpdates entry for version ${headCourse.version} in course.json (or create a new file instead).`,
				);
			} else if (!section.includes(file)) {
				addError(
					`${file}: seed update for ${headCourse.version} must mention "${file}" in CHANGELOG.md under ## [${headCourse.version}].`,
				);
			}
		}
	}

	return { errors, breaking };
}
