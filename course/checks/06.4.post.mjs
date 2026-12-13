// Post-merge proof for 06.4: run by the progress bot after the merge.
export default async function verify({ gh, pr }) {
  let file;
  try {
    file = await gh.request('/{repo}/contents/modules/06-committing-bots/playground/MERGED.md?ref=results');
  } catch {
    return { ok: false, reason: 'MERGED.md not found on results' };
  }
  const text = Buffer.from(file.content, 'base64').toString('utf8');
  return new RegExp(`#${pr.number}\\b`).test(text)
    ? { ok: true }
    : { ok: false, reason: `the bot has not recorded #${pr.number} in MERGED.md yet` };
}
