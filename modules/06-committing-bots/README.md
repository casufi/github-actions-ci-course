# Module 06: Bots that commit

**Goal:** let a workflow change the repository safely: commit generated files to a PR, push to a protected branch after a merge, and survive the things that go wrong when several runs write at once.

**You will learn:** committing from a workflow, why `GITHUB_TOKEN` pushes start no workflows, GitHub App installation tokens, loop guards, `[skip ci]` and its limits, concurrency queues, and push races with a retry that never forces.

**Tasks:** 06.1 ⭐⭐ (20), 06.2 ⭐⭐⭐ (35), 06.3 ⭐⭐⭐ (35), 06.4 ⭐⭐⭐ (35), then an optional quiz (up to 8 bonus points).

**Playground:** [`playground/`](playground/) has `data/*.json`, a `generate.mjs` that builds `generated/contributors.md`, an empty `scripts/` folder and `MERGED.md`. You add a contributor in `data/` (06.1) and write `scripts/push-with-retry.mjs` (06.3). Your bots write `generated/`, `race/` and `MERGED.md`: do not edit those by hand.

This is the second half of the capstone's machinery: module 08's changelog bot is 06.4 plus the 05.3 parser.

**Before you start:** you need the GitHub App from task 03.4 (variable `COURSE_BOT_CLIENT_ID`, secret `COURSE_BOT_PRIVATE_KEY`, installed on this repository, and allowed to bypass the `results` ruleset). Tasks 06.2 and 06.4 use it.

---

## 1. Committing from a workflow

A runner is a fresh machine with a clone of your repository. To commit, the job needs three things:

1. **Write access:** `permissions: contents: write` for `GITHUB_TOKEN`, or another token (section 3).
2. **A branch to push to.** On `pull_request`, `actions/checkout` checks out the temporary *merge commit* (module 01) in "detached HEAD" state, which means no branch is checked out, only a commit; there is nothing to push that back to. Check out the PR branch instead: `ref: ${{ github.head_ref }}`.
3. **An identity.** The runner has no git user. Set one; the usual bot identity is:

```yaml
- run: |
    git config user.name "github-actions[bot]"
    git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
```

`actions/checkout` keeps the token for git (`persist-credentials`, on by default: a credentials file under `$RUNNER_TEMP` that the clone's git config points to), so a later `git push` is authenticated with it.

Always commit **only when something changed**. `git diff --quiet` exits `1` when there are changes, `git status --porcelain` prints them:

```bash
node generate.mjs
if git diff --quiet; then echo "Up to date"; exit 0; fi
git commit -am "chore: regenerate"
git push
```

`git diff --quiet` and `git commit -a` only see files git already tracks. A bot that creates **new** files (06.3 writes `race/cell-<n>.txt`) must `git add <path>` first and then test the staged changes with `git diff --cached --quiet`; `git status --porcelain` also lists untracked files.

That only works if the generator is **deterministic**: same input, byte-identical output (stable sort, no timestamps). Otherwise every run "changes" the file and the bot commits forever.

A bot that pushes to a PR branch only works for PRs from the **same repository**: a fork's branch is not yours, and fork PRs get a read-only token anyway (module 03). Guard the job with `if: github.event.pull_request.head.repo.full_name == github.repository`.

📖 [checkout: push a commit using the built-in token](https://github.com/actions/checkout#push-a-commit-using-the-built-in-token), [Modifying the permissions for `GITHUB_TOKEN`](https://docs.github.com/en/actions/tutorials/authenticate-with-github_token#modifying-the-permissions-for-the-github_token), [`github.head_ref`](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#github-context)

## 2. `GITHUB_TOKEN` does not start workflows

Events caused by `GITHUB_TOKEN` start **no new workflow runs** (the exceptions are `workflow_dispatch` and `repository_dispatch` events sent with it through the API, module 03). For a push to a branch, no `push` workflow runs at all. For a push to a **PR's** branch, GitHub creates the `pull_request` runs (`synchronize`), but in an **approval-required** state. This is deliberate: it stops a bot from triggering itself forever.

The side effect: the checks on the bot's commit **do not start by themselves**. The PR's merge box shows **Approve workflows to run**, and until someone with write access clicks it, the required `course-check` does not report on the new head commit, so the ruleset blocks the merge. You will see this in task 06.1. Approving works, but only for that commit: every bot push needs it again. Closing and reopening the PR also works, because `reopened` then comes from you, not from the bot, and so does a commit of your own pushed to the PR branch. Re-running the earlier check does not help: it checks the old commit, not the bot's new head commit. The real fix is section 3: pushes made with a GitHub App token start workflows normally.

📖 [When `GITHUB_TOKEN` triggers workflow runs](https://docs.github.com/en/actions/concepts/security/github_token#when-github_token-triggers-workflow-runs), [Re-running workflows and jobs (a re-run uses the original `GITHUB_SHA`)](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/re-run-workflows-and-jobs)

## 3. GitHub App installation tokens

A **GitHub App** is a bot identity owned by you, with its own permissions, installed on chosen repositories. In a workflow, you exchange the App's private key for a short-lived **installation token** (one hour):

```yaml
- id: app-token
  uses: actions/create-github-app-token@v3
  with:
    client-id: ${{ vars.COURSE_BOT_CLIENT_ID }}
    private-key: ${{ secrets.COURSE_BOT_PRIVATE_KEY }}
- uses: actions/checkout@v7
  with:
    token: ${{ steps.app-token.outputs.token }}
```

Compared with the alternatives:

| | `GITHUB_TOKEN` | Personal access token | GitHub App token |
| --- | --- | --- | --- |
| Starts workflows on push | No | Yes | Yes |
| Tied to a person | No | **Yes**: leaves with them, acts as them | No |
| Lifetime | The job | Until it expires or is revoked | One hour |
| Can bypass a ruleset | No | As its owner's role | Yes, if added as a bypass actor |

Because App pushes **do** start workflows, you need loop guards (section 4). Because the App can bypass the `results` ruleset, the token is as powerful as an admin push: create it only in jobs that need it, never in a job that runs untrusted code, and never print it.

The commit author is your choice in `git config`. To show the App as the author, use `<app-slug>[bot]` and its noreply email `<bot-user-id>+<app-slug>[bot]@users.noreply.github.com`. The action outputs `app-slug`; the user id comes from `gh api "/users/<app-slug>[bot]" --jq .id`.

📖 [Making authenticated API requests with a GitHub App in a GitHub Actions workflow](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/making-authenticated-api-requests-with-a-github-app-in-a-github-actions-workflow), [actions/create-github-app-token](https://github.com/actions/create-github-app-token#readme)

### Real-world pattern: one repository writes to another

A common setup: a separate deployment repository computes the next version and writes it into the `package.json` of the project's repository. The job then clones and pushes a **second** repository. `GITHUB_TOKEN` cannot do that: it only reaches the repository whose workflow runs. An App installed on both repositories can:

```yaml
- id: app-token
  uses: actions/create-github-app-token@v3
  with:
    client-id: ${{ vars.DEPLOY_BOT_CLIENT_ID }}
    private-key: ${{ secrets.DEPLOY_BOT_PRIVATE_KEY }}
    repositories: my-app           # a token for the other repository (same owner)
    permission-contents: write     # and no more than the push needs
- uses: actions/checkout@v7
  with:
    repository: my-org/my-app      # clone the other repository...
    token: ${{ steps.app-token.outputs.token }}
    path: my-app                   # ...into a folder of its own
- working-directory: my-app
  env:
    VERSION: ${{ steps.next.outputs.version }}   # computed by an earlier step
  run: |
    npm version "$VERSION" --no-git-tag-version  # writes package.json and package-lock.json
    # git config user.name / user.email as in section 1
    git commit -am "chore: set version $VERSION"
    git push
```

What to think about:

- **Install the App on the target repository.** `repositories:` limits the token to the repositories you list, and `permission-<name>` inputs limit what it may do there.
- **The push starts the target's workflows**, because it is an App push (section 2). That is usually wanted: the project's CI checks the new version. If the target has its own bot that reacts to pushes, the loop guards of section 4 apply there.
- **A protected target branch** needs the App on its ruleset's bypass list (as in task 06.4), or a pull request instead of a push. For a production repository, a PR that a person merges is often the safer design.
- **One owner per file.** Once another repository writes `version`, a person editing it by hand in the project creates conflicts. Decide which side owns the field, and say so in the project's README.

📖 [actions/checkout: checkout multiple repos](https://github.com/actions/checkout#checkout-multiple-repos-private), [create-github-app-token: a token for several repositories](https://github.com/actions/create-github-app-token#create-a-token-for-multiple-repositories-in-the-current-owners-installation), [`permission-<permission name>`](https://github.com/actions/create-github-app-token#permission-permission-name), [`npm version`](https://docs.npmjs.com/cli/commands/npm-version)

## 4. Loop guards

A bot that reacts to pushes and also pushes can loop. Use more than one guard, because each has gaps:

- **Idempotence.** The best guard: on the second run there is nothing to change, so there is no commit (section 1).
- **Who caused the event.** `github.event.sender.type` is `'Bot'` for Apps and `github-actions[bot]`. `if: github.event.sender.type != 'Bot'` skips the job for bot-caused events, while other workflows (your CI) still run on the bot commit.
- **Paths.** A bot that only writes `generated/` should not trigger on `generated/**`. This guard works for `push`, where `paths` looks at the pushed commits. On `pull_request`, `paths` looks at the whole PR diff (base...head): once the PR changes `data/`, every later commit, the bot's included, passes a `data/**` filter. On PRs, rely on the other guards.
- **`[skip ci]`.** A commit message containing `[skip ci]`, `[ci skip]`, `[no ci]`, `[skip actions]` or `[actions skip]`, or a `skip-checks: true` trailer, skips workflows triggered by `push` and `pull_request` for that commit. It skips **all** of them, so it suits a commit that only touches a log (like `PROGRESS.md`), and is wrong for a commit whose CI you want (like a regenerated file in a PR). It also does nothing for other events.

📖 [Skipping workflow runs](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/skip-workflow-runs), [`github` context: `event`](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#github-context)

## 5. Concurrency: cancel or queue

Two runs that push to the same branch at the same time race. A `concurrency` group allows **one running** run per group. What happens to the next one depends on the settings:

```yaml
concurrency:
  group: changelog-bot        # fixed name: one queue for the whole repository
  cancel-in-progress: false   # never kill a bot halfway through its push
```

- `cancel-in-progress: true`: the new run cancels the running one. Right for CI on a PR (only the latest commit matters), **wrong for a bot**: a cancelled bot may have written half its work.
- Without it, the group holds one running and **one pending** run. A third run **replaces** the pending one, which is cancelled. For "rebuild everything from the current state" bots, like `course-progress.yml`, that is fine: the last run does all the work.
- `queue: max` keeps every pending run in order (up to 100 per group), for bots where each event matters. It cannot be combined with `cancel-in-progress: true`.

Three runs start one after another in the same group, Run 2 and Run 3 while Run 1 is still running (otherwise each simply runs after the previous one):

| Settings | Run 1 | Run 2 | Run 3 | Good for |
| --- | --- | --- | --- | --- |
| `cancel-in-progress: true` | cancelled | cancelled | runs | PR CI: only the latest commit matters |
| `cancel-in-progress: false` | runs | pending, then cancelled when Run 3 arrives | runs after Run 1 | bots that rebuild from the current state (`course-progress.yml`) |
| `cancel-in-progress: false` + `queue: max` | runs | runs after Run 1 | runs after Run 2 | bots where every event matters |

Rule of thumb: CI cancels, bots queue.

> actionlint 1.7.12 does not know `concurrency.queue` yet and reports it as an unexpected key. The course's `.github/actionlint.yaml` ignores exactly that message. When a tool is older than a feature, silence the one false positive with a comment that says why, rather than turning the check off.

📖 [Control the concurrency of workflows and jobs](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency), [`concurrency` syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#concurrency)

## 6. Push races and retries

A concurrency group only serialises runs **of one workflow**. A person can still merge a PR between your bot's checkout and its push, and the push is rejected as non-fast-forward. The safe reaction:

1. `git pull --rebase` (put your commit on top of the new remote head);
2. push again;
3. after N attempts, or on a real conflict, **give up loudly** (and `git rebase --abort` so the clone is clean).

Never `--force`: it would delete the other person's commit. And on a protected branch, the ruleset rejects it anyway.

When you run git from Node.js, use `execFileSync('git', [...args])` or `spawnSync`: arguments are passed as an array, no shell parses them, so a branch name cannot inject a command.

📖 [`git push`](https://git-scm.com/docs/git-push), [`git pull --rebase`](https://git-scm.com/docs/git-pull), [Node.js `child_process.execFileSync`](https://nodejs.org/docs/latest/api/child_process.html#child_processexecfilesyncfile-args-options)

## 7. A real bot, dissected

Open [`.github/workflows/course-progress.yml`](../../.github/workflows/course-progress.yml), the bot that updates your `PROGRESS.md`. You can now read every line:

- `pull_request` `closed` on `results`, and `if:` merged: runs after merges, not after a PR is closed unmerged.
- `release` `published`: runs when a release is published (the proof of 08.4); `workflow_dispatch`: you can run it by hand.
- `concurrency: course-progress`, `cancel-in-progress: false`: one at a time, never cancelled; a replaced pending run is fine because the script **rebuilds** the whole file from all merged PRs.
- App token when configured, `GITHUB_TOKEN` otherwise: the App can bypass the `results` ruleset you added in 03.4.
- No `cache:` and `package-manager-cache: false`: the job restores no cache at all. Anything restored from a cache is untrusted input, and this job holds a token that can push (module 04, section 3).
- Commits only when `PROGRESS.md` changed, with `[skip ci]`, and retries the push with `pull --rebase`.

## 8. CI hygiene

New rule from this module, applied to all your workflows:

- **`push-needs-concurrency`:** a job that runs `git push` (or your `push-with-retry.mjs`) is in a `concurrency` group, at job or workflow level, so two runs of it never race unplanned.

---

## Tasks

The [`playground/`](playground/) has `data/*.json`, a deterministic `generate.mjs` that writes `generated/contributors.md`, an empty `scripts/` folder and `MERGED.md`. In the tasks, `playground/` means `modules/06-committing-bots/playground/`.

Submit each task as a PR into `results` titled `[06.N] ...`, as in [module 01](../01-workflow-basics/README.md#how-to-submit-a-task). Several tasks of this module can go in one PR (`[06.3, 06.4] ...`); see [How points are credited](../../README.md#how-points-are-credited). **Exception: 06.1 and 06.2 need separate PRs, 06.1 first**, so a whole-module `[06]` PR cannot pass here. 06.2 rewrites the 06.1 workflow, and the 06.1 checks look for the first version (`GITHUB_TOKEN`, no App token). In each job, use only the actions that the task names, plus `actions/setup-node` where the job runs `node` or `npm`: the hygiene rule `no-extra-actions` ([module 01, section 9](../01-workflow-basics/README.md#9-ci-hygiene-enforced-from-this-module-on)) checks it.

### 06.1 ⭐⭐ Commit from a workflow (20 points)

Create `.github/workflows/m06-autofix.yml`:

- on `pull_request` to `results`, only when `modules/06-committing-bots/playground/data/**` or `modules/06-committing-bots/playground/generate.mjs` change;
- one job with the id `regenerate`, skipped for PRs from forks (`if: github.event.pull_request.head.repo.full_name == github.repository`), with `contents: write` ([section 1](#1-committing-from-a-workflow)). It pushes, so it needs a `concurrency` group too ([section 8](#8-ci-hygiene), Hint 1);
- checks out the PR branch (`ref: ${{ github.head_ref }}`), runs `node modules/06-committing-bots/playground/generate.mjs` (it finds its files by itself, from any folder), and commits and pushes `generated/contributors.md` **only if it changed** (test with `git diff --quiet` or `git status --porcelain`), as `github-actions[bot]` (set with `git config user.name` and `git config user.email`), with `GITHUB_TOKEN`. Section 1 shows each of these.

In your PR, add a contributor **without** running the generator: a new file such as `data/linus.json` with `{ "name": "Linus", "commits": 12 }`. The bot should commit the regenerated file to your branch.

Then watch what happens to the checks on the bot's commit (section 2). To get `course-check` to run, click **Approve workflows to run** in the PR, or close and reopen the PR (on the PR page, or `gh pr close <number> && gh pr reopen <number>`).

<details>
<summary>Hint 1: the hygiene check fails</summary>

Your job pushes, so it needs a `concurrency` group. Use one per PR, for example `autofix-${{ github.event.pull_request.number }}`.
</details>

<details>
<summary>Hint 2: "You are not currently on a branch"</summary>

You checked out the merge commit. Pass `ref: ${{ github.head_ref }}` to `actions/checkout`.
</details>

### 06.2 ⭐⭐⭐ A loop-safe bot (35 points)

Change `m06-autofix.yml` so the bot pushes with your **GitHub App** token, and its commit gets a normal `course-check` run without approving or reopening:

- an `actions/create-github-app-token@v3` step (with an `id`, [section 3](#3-github-app-installation-tokens)) using `vars.COURSE_BOT_CLIENT_ID` and `secrets.COURSE_BOT_PRIVATE_KEY`, which you stored in [task 03.4](../03-permissions-and-security/README.md#034--protect-results-with-a-ruleset-20-points); checkout uses its token (`token: ${{ steps.<id>.outputs.token }}`);
- the job is also skipped when a bot caused the event: add `github.event.sender.type != 'Bot'` to the job's `if`, next to the fork check ([section 4](#4-loop-guards));
- no `[skip ci]`: the point is that CI runs on the bot commit;
- commit as your App (`<app-slug>[bot]`), not as `github-actions[bot]`.

Test it in a new PR that changes `data/` again. The grader looks for a commit by your App's bot, and a `course-check` run on it.

<details>
<summary>Hint 1: why the sender check?</summary>

Your App's push fires `synchronize` on the PR. Without a guard, the bot runs again; idempotence stops it from committing, but it still wastes a run. With `sender.type != 'Bot'` it is skipped, and `course-check` (which has no such guard) still runs.
</details>

<details>
<summary>Hint 2: the bot identity</summary>

The token step outputs `app-slug`. Read the bot user's id with `gh api "/users/${SLUG}[bot]" --jq .id` (pass the App token as `GH_TOKEN`), then set the noreply email from section 3.
</details>

### 06.3 ⭐⭐⭐ Push races and retries (35 points)

Write `playground/scripts/push-with-retry.mjs` (built-ins only):

- usage: `node push-with-retry.mjs --branch <name> [--attempts <n>] [--remote <name>]`; defaults: 3 attempts, remote `origin`;
- pushes `HEAD` to the branch; if rejected, `git pull --rebase` and tries again, up to the number of attempts;
- on a rebase conflict: `git rebase --abort`, then exit `1`; after the last failed attempt: exit `1`; bad arguments: exit `2`;
- runs git with `execFileSync`/`spawnSync` and argument arrays; **never** forces.

Then create `.github/workflows/m06-race.yml` that proves it:

- on `pull_request` for `results`. A `paths:` filter on `modules/06-committing-bots/playground/scripts/**` and the workflow file itself is a good idea, so later PRs do not start the race;
- a setup job that creates (or resets) the branch `bot/race-<PR number>` from the commit the run checked out;
- a matrix job with three cells (`fail-fast: false`) that needs the setup job; each cell checks out the race branch, writes `playground/race/cell-<n>.txt`, commits and pushes with your script at the same moment as the others.

The grader runs your script against real local git repositories: no race, a lost race, a real conflict, a remote that rejects every push (it counts your attempts), and bad usage. On GitHub it checks that all three cells landed their file.

<details>
<summary>Hint 1: testing locally</summary>

`git init --bare /tmp/remote.git`, clone it twice, commit in both, push from one, then run your script in the other. That is exactly what the grader does.
</details>

<details>
<summary>Hint 2: a branch per PR, reset each time</summary>

The setup job may force-push *its own scratch branch*: `git push --force origin "HEAD:refs/heads/bot/race-$PR"`. That is not your bot forcing over someone's work; the script itself must never force.
</details>

<details>
<summary>Hint 3: the hygiene rule</summary>

Racing jobs that push need a `concurrency` group too. A workflow-level group per PR keeps two runs of the race from overlapping, while the three cells inside one run still race each other.
</details>

### 06.4 ⭐⭐⭐ A bot that pushes to a protected branch (35 points)

Create `.github/workflows/m06-merged.yml` that records every merged PR in `playground/MERGED.md` on `results`:

- on `pull_request` `closed` to `results`; job id `record`, runs only if the PR was merged;
- one fixed `concurrency` group for all runs, `cancel-in-progress: false` ([section 5](#5-concurrency-cancel-or-queue));
- creates an App token (`actions/create-github-app-token@v3` in a step with an `id`, as in 06.2), and checks out `results` with it (`ref: results`, `token:`);
- `GITHUB_TOKEN` gets no write scope;
- appends a line like `- #12 Title of the PR`, but **skips** if the PR is already recorded (re-runs must not duplicate it): test with `grep -qF` before appending (Hint 2);
- the title (`github.event.pull_request.title`) goes through `env` ([module 03, section 3](../03-permissions-and-security/README.md#3-script-injection));
- commits with `[skip ci]` and pushes with your `push-with-retry.mjs`.

This task is proven **after** the merge: `PROGRESS.md` shows it as pending until your bot has recorded the PR's own number in `MERGED.md`. The progress bot waits up to 4 minutes for it. If your bot took longer, run **Actions → Course progress → Run workflow** on `results` (or `gh workflow run course-progress.yml --ref results`).

<details>
<summary>Hint 1: the push is rejected by the ruleset</summary>

Check that your App is a bypass actor of the `results` ruleset (task 03.4), and that checkout received the App token, not the default one.
</details>

<details>
<summary>Hint 2: idempotent append</summary>

`grep -qF -- "- #$PR " MERGED.md && exit 0` before appending. Note the space after the number: `#1` must not match `#12`.
</details>

<details>
<summary>Hint 3: testing a bot that runs on the merge</summary>

The merge of this PR is the bot's first real run. Before it, let actionlint and course-check check the file, and try the append part of your script (everything before the commit) in a terminal, with the environment variables set by hand, for example `PR=12 TITLE='Some title'`. Run it twice: the second run must change nothing. After the merge, find the bot's run and, if it failed, fix it as [module 01](../01-workflow-basics/README.md#testing-what-happens-after-the-merge) shows: the task stays pending until the bot records a PR named `[06.4] ...`: this one after a re-run, or the PR with your fix.
</details>

---

## Practice questions

1. Your bot pushes with `GITHUB_TOKEN` to a PR branch. Why do the checks on its commit not start by themselves?
   <details><summary>Answer</summary>Events caused by `GITHUB_TOKEN` start no new runs on their own, to prevent loops. On a PR, the `pull_request` runs for the bot's push are created but wait for **Approve workflows to run**; nothing reports until someone approves them or reopens the PR.</details>

2. Why check out `github.head_ref` instead of the default ref in a `pull_request` bot?
   <details><summary>Answer</summary>The default is the merge commit of the PR into its base, in detached HEAD. You cannot push it back to the PR branch.</details>

3. Name two reasons to prefer a GitHub App token over a personal access token for a bot.
   <details><summary>Answer</summary>It is not tied to a person (no access lost or misused when they leave, commits are not "by them"), it expires after an hour, its permissions are per App and per installation, and it can be a ruleset bypass actor.</details>

4. A bot commits a regenerated file to a PR with `[skip ci]`. What is wrong with that?
   <details><summary>Answer</summary>It skips all `push` and `pull_request` workflows for that commit, including the CI that should test the new head. The PR can no longer be verified (or merged, if checks are required).</details>

5. Two merges land within seconds. Your bot has `concurrency: { group: bot, cancel-in-progress: true }`. What can go wrong?
   <details><summary>Answer</summary>The second run cancels the first, possibly between its commit and its push, so the first merge is never processed. Bots should use `cancel-in-progress: false`.</details>

6. With `cancel-in-progress: false`, three runs start in a row. What happens to the second?
   <details><summary>Answer</summary>It waits as the pending run, then the third replaces it, and the second is cancelled. Use `queue: max` if every run must execute.</details>

7. Your bot's push is rejected as non-fast-forward. Why not `git push --force`?
   <details><summary>Answer</summary>The rejection means someone else pushed. Forcing deletes their commit. Rebase on the new head and retry, and fail if it conflicts.</details>

8. Why is a deterministic generator a loop guard?
   <details><summary>Answer</summary>The second run produces byte-identical output, `git diff` is empty, the bot does not commit, and nothing new is triggered.</details>

### Quiz (optional, up to 8 bonus points)

The practice questions above earn no points. For points, take the module quiz: 8 questions from a bank of 12, different from the ones above, each with one or more correct answers.

```bash
npm run quiz -- 06
```

Run it in your copy with `gh` logged in, on whatever branch you are on (uncommitted changes are fine). You do **not** create a branch or switch to one: at the end the command shows your score with explanations and asks "Open a PR with these answers? (Y/n)" (Enter = yes). Then it creates its own branch `quiz/06-<time>` from `origin/results` in a temporary folder, writes `progress/quiz/06.json`, pushes it and opens the PR `[06.quiz] Quiz` into `results`, and prints the PR link. Your folder and branches stay as they are. Merge the PR once course-check is green. Retake it as often as you like; the best attempt counts. `npm run quiz -- 06 --practice` tries it without submitting, and `npm run quiz -- 06 --submit` sends your last saved answers: after you answered **n** to "Open a PR with these answers?" (nothing is sent or scored until then), or if the push or the PR failed. Taking the quiz again replaces the saved answers. Details: [Points and levels](../../README.md#points-and-levels).
