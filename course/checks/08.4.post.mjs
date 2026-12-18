// Post-merge proof for 08.4: a GitHub release exists whose version is in CHANGELOG.md on results.
// The release is made by hand after the merge, so the progress bot does not wait for it:
// publishing the release starts course-progress.yml again.
export const waitAfterMerge = false;

export default async function verify({ gh }) {
	const releases = await gh.request('/{repo}/releases?per_page=20');
	let file;
	try {
		file = await gh.request('/{repo}/contents/modules/08-capstone-changelog/playground/CHANGELOG.md?ref=results');
	} catch {
		return { ok: false, reason: 'CHANGELOG.md not found on results' };
	}
	const text = Buffer.from(file.content, 'base64').toString('utf8');
	const hit = releases.find((r) => !r.draft && new RegExp(`^## \\[${r.tag_name.replace(/^v/, '').replace(/\./g, '\\.')}\\] - \\d{4}-\\d{2}-\\d{2}$`, 'm').test(text));
	return hit ? { ok: true } : { ok: false, reason: 'run m08-release.yml: no published release matches a version in CHANGELOG.md on results yet' };
}
