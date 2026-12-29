# Module 08: Capstone, a changelog system

**Goal:** put everything together into a system a real team could use. Every PR describes its user-visible changes; after the merge, a bot adds them to the `Unreleased` section of the playground's `CHANGELOG.md`; a release moves `Unreleased` into a dated version, tags it and publishes a GitHub release.

**You will use:** the PR description validator (05.3), bots that push to a protected branch (06), push retries (06.3), App tokens (06), composite actions and lockfiles (07), and everything about permissions and untrusted input (03).

**Tasks:** 08.1 ⭐⭐ (20), 08.2 ⭐⭐⭐ (35), 08.3 ⭐⭐⭐ (35), 08.4 ⭐⭐⭐ (35), then an optional quiz (up to 8 bonus points).

**Playground:** [`playground/`](playground/) has `CHANGELOG.md` (in your first module 08 PR, replace `OWNER/REPO` in its links with your copy's owner and name, for example `octocat/my-ci-course`), a `package.json` with `semver`, and empty `src/`, `scripts/` and `test/` folders. Here you write the changelog library, its tests and the bots' scripts; your bots then update `CHANGELOG.md`. It reuses your module 05 validator and module 06 push script.

---

## 1. The design

```text
 PR opened/edited ──► m08-description.yml ──► sticky comment: changelog preview or errors
                                              (fails the check if the description is invalid)
 PR merged ─────────► m08-changelog.yml ────► CHANGELOG.md: entries under ## [Unreleased]
                                              (App token, queued, idempotent, [skip ci])
 You, manually ─────► m08-release.yml ──────► ## [x.y.z] - date, tag vx.y.z, GitHub release
```

Why this split:

- **The author writes the entry**, in the PR, where reviewers can read it. Commit messages are a poor source: they describe how code changed, not what users notice.
- **The check runs before the merge**, so a bad entry is fixed by the author, not by the release manager.
- **The bot runs after the merge**, on the trusted `results` branch, with the PR text treated as data.
- **Releases are deliberate.** A person decides when and which version. The workflow does the boring, error-prone parts.

## 2. Keep a Changelog

The format this course uses:

```markdown
# Changelog

## [Unreleased]

### Added

- Dark mode (#12)

## [0.1.0] - 2026-12-01

### Fixed

- Crash on start (#3)

[unreleased]: https://github.com/OWNER/REPO/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/OWNER/REPO/releases/tag/v0.1.0
```

- Newest first, one `## [version] - YYYY-MM-DD` per release, an `## [Unreleased]` section on top.
- Changes are grouped by type, in this order: **Added, Changed, Deprecated, Removed, Fixed, Security**.
- Link references at the bottom make each version heading a link to its diff.
- Versions follow Semantic Versioning: a breaking change bumps major, a feature minor, a fix patch. The biggest change decides, and the parts after the bumped one reset to 0: from 1.4.2, a feature and a fix give 1.5.0, a breaking change gives 2.0.0.

📖 [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/), [Types of changes](https://keepachangelog.com/en/1.1.0/#types), [What about GitHub Releases?](https://keepachangelog.com/en/1.1.0/#github-releases), [Semantic Versioning](https://semver.org/spec/v2.0.0.html) (rules 6–8: patch, minor and major, and which parts reset to 0)

## 3. PR templates

A file `.github/pull_request_template.md` pre-fills the description of every new PR. Put the instructions in HTML comments: they guide the author and disappear from the rendered description, and your validator ignores them. An **untouched** template must fail the check, or people will merge it unfilled.

📖 [Creating a pull request template](https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/creating-a-pull-request-template-for-your-repository)

## 4. Sticky comments

A check that only says "failed" makes people dig through logs. Better: a comment on the PR that shows the result, and is **updated** on every run instead of adding a new one. `gh pr comment --edit-last --create-if-none` edits the last comment written by the same identity, or creates one. A marker such as `<!-- changelog-preview -->` at the start lets humans and scripts find it.

`--edit-last` finds the comment **by author**, not by marker. Every workflow that comments with `GITHUB_TOKEN` writes as the same author, `github-actions[bot]`. With two such workflows on one PR, whichever runs later edits the other's comment. Production bots therefore look the comment up **by its marker**. With `--paginate`, `--jq` runs once per page, so two pages could each print an id; `head -n 1` keeps the first:

```bash
marker='<!-- changelog-preview -->'
id=$(gh api "repos/$GITHUB_REPOSITORY/issues/$PR_NUMBER/comments" --paginate \
  --jq "[.[] | select(.body | startswith(\"$marker\"))][0].id // empty" | head -n 1)
if [ -n "$id" ]; then
  gh api -X PATCH "repos/$GITHUB_REPOSITORY/issues/comments/$id" -F body=@"$RUNNER_TEMP/comment.md"
else
  gh api -X POST "repos/$GITHUB_REPOSITORY/issues/$PR_NUMBER/comments" -F body=@"$RUNNER_TEMP/comment.md"
fi
```

PR comments are issue comments in the API, which is why the paths say `issues`. `PR_NUMBER` comes from `env` (`github.event.pull_request.number`). Both approaches pass task 08.1; the marker one is the one that survives a second bot.

The pattern for "comment, then fail":

```yaml
- id: check
  continue-on-error: true     # the step "fails", the job goes on
  run: ...
- run: gh pr comment ...       # always runs
- if: steps.check.outcome == 'failure'
  run: exit 1                  # now fail the job
```

`steps.<id>.outcome` is the result before `continue-on-error` is applied; `conclusion` is after (always `success` here).

Fork PRs get a read-only token, so they cannot comment; the check itself still runs. (Module 03 shows the `workflow_run` pattern if you ever need comments on fork PRs.)

📖 [`gh pr comment`](https://cli.github.com/manual/gh_pr_comment), [`gh api`](https://cli.github.com/manual/gh_api), [REST: issue comments](https://docs.github.com/en/rest/issues/comments), [`steps` context: `outcome` and `conclusion`](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#steps-context), [`continue-on-error`](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idstepscontinue-on-error)

## 5. The changelog library

The library is pure: text in, text out. That makes the hard part (editing Markdown without breaking it) testable with strings, and the CLIs thin. Its rules (task 08.2) are the contract every bot relies on, so the hidden tests are strict:

- edits touch **only** the Unreleased section (and, for a release, the new version and the link references); everything else stays byte for byte;
- re-running with the same input changes nothing (**idempotence**, the main loop guard of module 06);
- invalid input throws, and the CLI turns that into exit code `1` without writing.

## 6. Releases

A release here is four steps, in this order, by the App:

1. `release.mjs` moves Unreleased into `## [x.y.z] - today` and writes the release notes to a file;
2. commit `chore(release): vx.y.z [skip ci]` and push to `results` (with retry);
3. `git tag vx.y.z` on that commit and push the tag;
4. `gh release create vx.y.z --notes-file notes.md --verify-tag`.

Without `--verify-tag`, if the tag from step 3 is missing, `gh release create` quietly creates the tag itself, on the latest commit of the default branch, which may be the wrong commit. With it, step 4 fails instead. If step 2 fails, nothing was published. If step 4 fails after step 3, do **not** re-run the workflow: **Re-run** starts the whole job again, and step 1 refuses a version that is already in the changelog. Fix the cause and create the release from the existing tag by hand: `gh release create vx.y.z --notes-file notes.md --verify-tag`, with that version's section of `CHANGELOG.md` as the notes, or on GitHub: **Releases** → **Draft a new release** → choose the existing tag → paste the notes → **Publish release**.

`workflow_dispatch` takes the version as input. Inputs are set by people with write access, but treat them like any input: through `env`, and validated (your library rejects anything that is not `x.y.z` and greater than the last version).

📖 [About releases](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases), [`gh release create`](https://cli.github.com/manual/gh_release_create), [Manually running a workflow](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow)

### Environments and OIDC (secretless publishing)

For production, add an **environment** to the release job (`environment: release`). An environment can require reviewers, so the job waits for a person to approve it, and it holds its own secrets, which the job sees only after the approval. Other workflows never see them.

The best secret is no secret. With `permissions: id-token: write`, a job can ask GitHub for a short-lived, signed **OIDC token** that says "this is workflow X of repository Y, on ref Z". A cloud provider or registry that trusts GitHub exchanges it for its own short-lived credentials. Nothing long-lived is stored in your secrets:

```text
job (id-token: write) ──OIDC token──► npm / AWS / GCP (trust policy: this repo, this workflow) ──► short-lived credential
```

- **npm trusted publishing:** configure your repository and workflow file as a trusted publisher on npmjs.com, give the job `id-token: write`, and `npm publish` needs no `NPM_TOKEN` (npm CLI 11.5.1 or later). For a public package from a public repository, npm adds **provenance** automatically: a signed record of which commit and workflow built it. (`npm publish --provenance` is the flag for the older, token-based way.)
- **Clouds:** AWS, Azure and Google Cloud accept the same token through their official login actions.

📖 [Deployment environments](https://docs.github.com/en/actions/concepts/workflows-and-actions/deployment-environments), [OpenID Connect](https://docs.github.com/en/actions/concepts/security/openid-connect), [npm trusted publishers](https://docs.npmjs.com/trusted-publishers#github-actions-configuration), [npm provenance](https://docs.npmjs.com/generating-provenance-statements)

## 7. What teams use instead

You built this to understand the moving parts. Before building one at work, look at the established tools:

| Tool | Source of entries | Release flow |
| --- | --- | --- |
| **This course** | A section in the PR description | Bot appends after merge; release by `workflow_dispatch` |
| **[Changesets](https://github.com/changesets/changesets)** | A small `.changeset/*.md` file committed with each PR (`npx changeset`) | A bot keeps a "Version Packages" PR open; merging it bumps versions and writes changelogs. Strong for monorepos. |
| **[release-please](https://github.com/googleapis/release-please)** | Conventional Commit messages (`feat:`, `fix:`) | A bot keeps a release PR open with the next version and changelog; merging it tags and releases. |
| **[GitHub generated release notes](https://docs.github.com/en/repositories/releasing-projects-on-github/automatically-generated-release-notes)** | PR titles and labels | Notes are generated at release time; no CHANGELOG file. |

Trade-offs: entries in the PR description are visible to reviewers but live outside the repository until merge; changeset files are reviewed as code; commit-message tools need disciplined commit messages (and squash merges). Whatever you choose, the same principles apply: entries written by the author, checked before merge, applied by an idempotent bot, releases as a deliberate step.

## 8. CI hygiene

New rule from this module, applied to all your workflows:

- **`workflow-locked`:** every one of your workflows is onboarded to `.github/workflows/actions.lock` with all its `uses:`. After adding or changing a workflow, run `gh actions-lock .github/workflows/m*.yml` and commit the result.

---

## Tasks

The [`playground/`](playground/) has `CHANGELOG.md` (replace `OWNER/REPO` in its links with your copy's owner and name), a `package.json` with `semver`, and empty `src/`, `scripts/` and `test/` folders. In the tasks, `playground/` means `modules/08-capstone-changelog/playground/`.

Reuse your earlier code instead of copying it:

- the module 05 validator: from a file in `playground/src/` or `playground/scripts/`, import it as `../../../05-reading-pr-data/playground/src/pr-description.mjs`;
- the module 06 push script: `node modules/06-committing-bots/playground/scripts/push-with-retry.mjs ...`.

Submit each task as a PR into `results` titled `[08.N] ...`, as in [module 01](../01-workflow-basics/README.md#how-to-submit-a-task). Several tasks of this module can go in one PR (`[08.1, 08.2] ...`), or the whole module (`[08] ...`); see [How points are credited](../../README.md#how-points-are-credited). In each job, use only the actions that the task names, plus `actions/setup-node` where the job runs `node` or `npm`: the hygiene rule `no-extra-actions` ([module 01, section 9](../01-workflow-basics/README.md#9-ci-hygiene-enforced-from-this-module-on)) checks it.

### 08.1 ⭐⭐ PR template and changelog preview (20 points)

1. Create `.github/pull_request_template.md` with `## Summary` and `## Changelog`, and HTML comments that explain the six types and `- none`. Unfilled, it must fail your validator; filled in, it must pass.
2. Write `playground/scripts/changelog-preview.mjs`. Usage: `node changelog-preview.mjs <out-file>`. It reads `PR_BODY` and `PR_NUMBER` from the environment and writes to `<out-file>` a Markdown comment that starts with `<!-- changelog-preview -->` and shows one of:
   - the entries as they will appear in the changelog (type, text, `#<number>`);
   - a note that there is no user-visible change (`- none`);
   - the errors.

   Exit `0` if the description is valid, `1` if not, `2` if `PR_NUMBER` is missing or not a number.
3. Create `.github/workflows/m08-description.yml` on `pull_request` (`opened`, `edited`, `synchronize`, `reopened`) to `results`:
   - a checkout (the script and your validator are files of the repository), then a step that runs the script, with an `id` and `continue-on-error: true`, and the body passed through `env`;
   - the job has `pull-requests: write` ([module 03, section 2](../03-permissions-and-security/README.md#permissions));
   - a step that creates or updates one sticky comment from the file, with `gh` or `actions/github-script` ([section 4](#4-sticky-comments));
   - a last step with `if: steps.<id>.outcome == 'failure'` that fails the job if the description was invalid (section 4 shows the pattern).
4. Clean up:
   - **delete `m05-description.yml`**: the new workflow replaces it;
   - delete `m03-token.yml` too: it was an exercise, and its `--edit-last` could overwrite your preview comment (section 4);
   - rebuild the lockfile (`rm .github/workflows/actions.lock && gh actions-lock .github/workflows/m*.yml`, see module 07), and remove the two deleted files from the file list in `m07-lock.yml`.

The grader checks that your PR has exactly one preview comment, posted by the workflow.

<details>
<summary>Hint 1: an untouched template passes</summary>

Your validator removes HTML comments before checking, so a template with only comments under `## Summary` is empty. If it still passes, the template probably has example text outside the comments.
</details>

<details>
<summary>Hint 2: where to write the comment file</summary>

`$RUNNER_TEMP` is a per-job temporary folder that is not in your checkout. Pass `"$RUNNER_TEMP/comment.md"` to the script, and then to whichever way you post it: `gh api ... -F body=@"$RUNNER_TEMP/comment.md"` for the marker lookup from section 4 (recommended), or `gh pr comment --body-file`.
</details>

<details>
<summary>Hint 3: the lockfile check fails</summary>

You added one workflow and deleted two. A run with file paths never removes entries of deleted workflows, so rebuild the lockfile: `rm .github/workflows/actions.lock && gh actions-lock .github/workflows/m*.yml`. Check in the diff that `m08-description.yml` is in `actions.lock` and the deleted files are not, and remove the deleted files from the `--verify` arguments in `m07-lock.yml`.
</details>

### 08.2 ⭐⭐⭐ The changelog library (35 points)

Write `playground/src/changelog.mjs` (you may use `semver`) that exports:

- **`addEntries(text, entries, pr)`** → `{ text, added }`. `entries` is the `[{ type, text }]` array from your validator, `pr` a positive integer (anything else throws).
  - Each entry becomes `- <text trimmed> (#<pr>)` under `### <Type>` in `## [Unreleased]`.
  - Types match case-insensitively and are written in canonical form; an unknown type throws.
  - Sections inside Unreleased are written in the order Added, Changed, Deprecated, Removed, Fixed, Security, as `### Type`, a blank line, the bullets, a blank line. New bullets go at the end of their section.
  - A line that is already there is not added again; `added` counts only new lines.
  - A `### Something` under Unreleased that is not one of the six types throws.
  - If there is no `## [Unreleased]`, create it above the first `## ` heading (or above the link references, or at the end).
  - Accept `\r\n` input. Leave everything outside Unreleased unchanged.
- **`releaseVersion(text, version, date)`** → `{ text, notes }`.
  - `version` is `x.y.z` (semver, no `v`), greater than the latest released version and not already present; `date` is a real calendar date `YYYY-MM-DD`. Otherwise throw.
  - Throw if Unreleased has no entries.
  - The Unreleased content becomes `## [version] - date` right below an empty `## [Unreleased]`. `notes` is that content without the heading.
  - If an `[unreleased]: <url>` link reference exists, the repository URL is that URL up to `/compare/` (or `/commits/`). Update it to `<repo>/compare/v<version>...HEAD` and add `[<version>]: <repo>/compare/v<previous>...v<version>` below it, or `<repo>/releases/tag/v<version>` for the first release. Without such a link, add no links.
- **`latestVersion(text)`** → the newest released version, or `null`.
- **`unreleasedEntries(text)`** → `[{ type, text }]` of the Unreleased bullets (text without the `- `), in section order.

Write at least 8 tests of your own in `playground/test/`. The grader runs about 25 hidden cases.

<details>
<summary>Hint 1: split, then render</summary>

Split the file into three parts: lines before `## [Unreleased]`, the Unreleased body (up to the next `## ` or the first link reference), and the rest. Parse only the body into a map of type → lines, change the map, render it canonically, and join the three parts. Everything outside the body is then untouched by construction.
</details>

<details>
<summary>Hint 2: real dates</summary>

`new Date('2026-02-30T00:00:00Z')` rolls over to March 2. Compare `toISOString().slice(0, 10)` with the input.
</details>

### 08.3 ⭐⭐⭐ The Unreleased bot (35 points)

1. Write `playground/scripts/update-changelog.mjs`:
   - reads `PR_BODY`, `PR_NUMBER` and `CHANGELOG_PATH` (default: the playground's `CHANGELOG.md`) from the environment;
   - validates the body with your 05.3 validator and adds the entries with `addEntries`;
   - writes the step output `changed=true` or `changed=false` to `$GITHUB_OUTPUT`;
   - exit `1` (and leave the file alone) for an invalid body, `2` if `PR_NUMBER` is missing or not a number. A body with `- none` changes nothing.
2. Create `.github/workflows/m08-changelog.yml`:
   - on `pull_request` `closed` to `results`, and the job runs only if the PR was merged;
   - one fixed concurrency group, `cancel-in-progress: false`;
   - creates an App token (`actions/create-github-app-token@v3`), and checks out `results` with it, as your 06.4 bot does ([module 06, section 3](../06-committing-bots/README.md#3-github-app-installation-tokens));
   - installs the playground's dependencies;
   - runs the script in a step with an `id`, with the body passed through `env`;
   - commits **only if `changed` is `true`**, in a step with `if: steps.<id>.outputs.changed == 'true'` (an `if` inside the script does not count), with `[skip ci]` in the message, and pushes with `push-with-retry.mjs`;
   - `GITHUB_TOKEN` gets no write scope.

This task is proven after the merge: the PR you merge for 08.3 needs at least one changelog entry, and `PROGRESS.md` shows the task as pending until `(#<its number>)` is in `CHANGELOG.md` on `results`. The progress bot waits up to 4 minutes for it. If your bot took longer, run **Actions → Course progress → Run workflow** on `results` (or `gh workflow run course-progress.yml --ref results`).

<details>
<summary>Hint 1: two bots, one branch</summary>

Your 06.4 bot also pushes to `results` after every merge, and so does the progress bot. They are in different concurrency groups, so they can race. That is exactly what `push-with-retry.mjs` is for.
</details>

<details>
<summary>Hint 2: the privileged job and the npm cache</summary>

This job holds a token that can push to a protected branch. Do not restore an npm cache that a PR run could have written: give `setup-node` no `cache:` input, and `package-manager-cache: false` to switch off its automatic npm cache (module 04, section 3; see `course-progress.yml`).
</details>

<details>
<summary>Hint 3: trying the bot before the merge</summary>

The workflow runs on the merge itself, so try the script first, on a copy of the changelog, from the repository root (`gh pr view` reads your PR's description):

```bash
cp modules/08-capstone-changelog/playground/CHANGELOG.md /tmp/CHANGELOG.md
PR_BODY="$(gh pr view --json body --jq .body)" PR_NUMBER=7 CHANGELOG_PATH=/tmp/CHANGELOG.md GITHUB_OUTPUT=/tmp/out \
	node modules/08-capstone-changelog/playground/scripts/update-changelog.mjs
cat /tmp/out /tmp/CHANGELOG.md
```

Run it twice: the second run must write `changed=false`. After the merge, find the bot's run as [module 01](../01-workflow-basics/README.md#testing-what-happens-after-the-merge) shows. If it failed, the task stays pending: fix the bot in a new PR named `[08.3] ...`, with at least one changelog entry.
</details>

### 08.4 ⭐⭐⭐ Release (35 points)

1. Write `playground/scripts/release.mjs`. Usage: `node release.mjs --version <x.y.z> [--date YYYY-MM-DD] [--notes <file>]` (parse it with `util.parseArgs`). It:
   - reads `CHANGELOG_PATH` (same default as 08.3);
   - calls `releaseVersion`; the date defaults to today, in UTC;
   - writes the changelog and, with `--notes`, the release notes to that file;
   - exits `1` without writing anything on any library error, `2` on usage errors.
2. Create `.github/workflows/m08-release.yml` on `workflow_dispatch`, with a required `string` input `version`, and a job `release` that:
   - is in a concurrency group with `cancel-in-progress: false`;
   - creates an App token (`actions/create-github-app-token@v3`), and checks out `results` with it;
   - installs the playground's dependencies if your library imports `semver`;
   - runs the script with `--notes`, passing the version through `env`;
   - commits `chore(release): v<version> [skip ci]` and pushes it with `push-with-retry.mjs`;
   - creates the tag `v<version>` and pushes it;
   - runs `gh release create ... --notes-file ... --verify-tag` with the App token as `GH_TOKEN`;
   - `GITHUB_TOKEN` gets no write scope.

After merging, run the workflow from the Actions tab (or `gh workflow run m08-release.yml -f version=0.2.0`). The task is proven when a published release matches a version in `CHANGELOG.md` on `results`. Publishing the release starts the progress bot. If the task is still pending, run **Actions → Course progress → Run workflow** on `results` (or `gh workflow run course-progress.yml --ref results`).

<details>
<summary>Hint 1: the tag must be on the release commit</summary>

Tag after `push-with-retry.mjs`: if the push had to rebase, `HEAD` is the rebased commit, and that is the one on `results`.
</details>

<details>
<summary>Hint 2: "Resource not accessible by integration"</summary>

The App needs **Contents: write** to create releases. Check its permissions, and accept the new permissions on its installation if you changed them.
</details>

<details>
<summary>Hint 3: trying the release before the merge, and a run that failed halfway</summary>

The **Run workflow** button appears only after the merge, so try the script first on the copy from 08.3 Hint 3, which has entries in Unreleased: `CHANGELOG_PATH=/tmp/CHANGELOG.md node modules/08-capstone-changelog/playground/scripts/release.mjs --version 0.2.0 --notes /tmp/notes.md`, then read both files.

If a run on GitHub fails halfway, look at what it already pushed before running it again. Once the release commit is on `results`, that version is in `CHANGELOG.md` and Unreleased is empty, so the same run fails a second time. Fix the workflow in a new PR named `[08.4] ...` with a changelog entry (your 08.3 bot adds it to Unreleased), merge it, and release the next version, for example `0.2.1`.
</details>

---

## Practice questions

1. Why should the changelog entry come from the PR description, not from commit messages, in this design?
   <details><summary>Answer</summary>The author writes it for users, reviewers see and can correct it before the merge, and it does not depend on commit discipline or the merge strategy.</details>

2. What is the difference between `steps.x.outcome` and `steps.x.conclusion` for a step with `continue-on-error: true` that fails?
   <details><summary>Answer</summary>`outcome` is `failure`; `conclusion` is `success`, because `continue-on-error` is applied to it.</details>

3. Why must the Unreleased bot be idempotent, when it only runs once per merge?
   <details><summary>Answer</summary>Runs are re-run by people, retried after failures, or replayed. A second run must not duplicate entries; idempotence makes every re-run safe.</details>

4. The bot reads the PR body from the `closed` event payload. Is that a problem for a body edited after the merge?
   <details><summary>Answer</summary>The payload is a snapshot from when the PR was closed, so later edits are not applied. That is usually what you want (the reviewed text); a re-run uses the same snapshot.</details>

5. Why does the release workflow use `--verify-tag`?
   <details><summary>Answer</summary>Without it, `gh release create` creates the tag itself at the default branch head when the tag does not exist on the remote, which could release the wrong commit.</details>

6. Your release commit was pushed, then `gh release create` failed. What is the state, and how do you recover?
   <details><summary>Answer</summary>The changelog and tag (if it was pushed) are on the remote, but there is no GitHub release. Fix the cause and create the release from the existing tag; do not re-run the whole workflow, because the version now exists and the script would refuse it.</details>

7. Why is `[skip ci]` right for the bot's changelog commits but wrong for the 06.2 autofix commits?
   <details><summary>Answer</summary>The changelog commit lands on `results` after the code was already checked and only changes a Markdown file. The autofix commit is a new PR head that CI must verify before merge.</details>

8. Name one situation where Changesets or release-please fits better than this course's design.
   <details><summary>Answer</summary>For example a monorepo publishing several packages (Changesets), or a team already using Conventional Commits that wants a release PR maintained automatically (release-please).</details>

### Quiz (optional, up to 8 bonus points)

The practice questions above earn no points. For points, take the module quiz: 8 questions from a bank of 12, different from the ones above, each with one or more correct answers.

```bash
npm run quiz -- 08
```

Run it in your copy with `gh` logged in, on whatever branch you are on (uncommitted changes are fine). You do **not** create a branch or switch to one: at the end the command shows your score with explanations and asks "Open a PR with these answers? (Y/n)" (Enter = yes). Then it creates its own branch `quiz/08-<time>` from `origin/results` in a temporary folder, writes `progress/quiz/08.json`, pushes it and opens the PR `[08.quiz] Quiz` into `results`, and prints the PR link. Your folder and branches stay as they are. Merge the PR once course-check is green. Retake it as often as you like; the best attempt counts. `npm run quiz -- 08 --practice` tries it without submitting, and `npm run quiz -- 08 --submit` sends your last saved answers: after you answered **n** to "Open a PR with these answers?" (nothing is sent or scored until then), or if the push or the PR failed. Taking the quiz again replaces the saved answers. Details: [Points and levels](../../README.md#points-and-levels). Then look at `PROGRESS.md`: if every task is there, you have reached the top level of this course.
