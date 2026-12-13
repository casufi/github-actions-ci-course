// Post-merge proof for 08.3: the bot added this PR's entries to Unreleased on results.
export default async function verify({ gh, pr }) {
  let file;
  try {
    file = await gh.request('/{repo}/contents/modules/08-capstone-changelog/playground/CHANGELOG.md?ref=results');
  } catch {
    return { ok: false, reason: 'CHANGELOG.md not found on results' };
  }
  const text = Buffer.from(file.content, 'base64').toString('utf8');
  return new RegExp(`\\(#${pr.number}\\)`).test(text)
    ? { ok: true }
    : { ok: false, reason: `no "(#${pr.number})" entry in CHANGELOG.md yet (the PR needs at least one changelog entry)` };
}
