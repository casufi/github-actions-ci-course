# Module 07: Organizing CI

**Goal:** stop copying YAML between workflows, and keep the actions your CI depends on pinned, reviewed and up to date.

**You will learn:** composite actions, reusable workflows (and when to use which), the `$/` self-repository reference, workflow dependency lockfiles, Dependabot for actions, and CODEOWNERS.

**Tasks:** 07.1 ⭐⭐ (20), 07.2 ⭐⭐ (20), 07.3 ⭐⭐ (20), then an optional quiz (up to 8 bonus points).

**Playground:** [`playground/`](playground/) has two small npm packages, `packages/versions` and `packages/tags`, each with its own lockfile and tests. You write no package code: your workflows build and test them.

---

## 1. The problem: copy-paste CI

By now most of your workflows start with the same three steps: checkout, setup-node with a cache, `npm ci`. When one of them changes (a new Node.js version, a cache fix), you edit every file, and you miss one. GitHub Actions has two tools for reuse:

| | Composite action | Reusable workflow |
| --- | --- | --- |
| Reuses | A list of **steps** | Whole **jobs** |
| Called from | A step: `steps[*].uses` | A job: `jobs.<id>.uses` |
| Runs on | The caller's runner, in the caller's job | Its own runners, its own jobs |
| Can set `runs-on`, `permissions`, `environment`, matrix | No | Yes |
| Logs | One step in the caller's log | Separate jobs in the run |
| Typical use | "Set up our toolchain" | "Our standard test (or deploy) pipeline" |

📖 [Reusable workflows versus composite actions](https://docs.github.com/en/actions/concepts/workflows-and-actions/reusing-workflow-configurations#reusable-workflows-versus-composite-actions)

## 2. Composite actions

A composite action is a folder with an `action.yml`:

```yaml
# .github/actions/hello/action.yml
name: Hello
description: Greets someone.
inputs:
  who:
    description: Who to greet.
    required: true
outputs:
  greeting:
    description: The greeting.
    value: ${{ steps.say.outputs.greeting }}
runs:
  using: composite
  steps:
    - id: say
      shell: bash
      env:
        WHO: ${{ inputs.who }}
      run: echo "greeting=Hello, $WHO" >> "$GITHUB_OUTPUT"
```

Rules that differ from workflow steps:

- Every `run` step needs an explicit **`shell`**. There is no default.
- Outputs are declared with a `value` that points at a step output.
- Inputs are **strings** (there are no typed inputs) and they are as untrusted as wherever the caller got them: pass them through `env`, never paste `${{ inputs.x }}` into `run`. Using them in keys like `working-directory` or `with:` is fine.
- The action's own files are at `$GITHUB_ACTION_PATH`.

📖 [Creating a composite action](https://docs.github.com/en/actions/tutorials/create-actions/create-a-composite-action), [Metadata syntax: `runs` for composite actions](https://docs.github.com/en/actions/reference/workflows-and-actions/metadata-syntax#runs-for-composite-actions), [`outputs` for composite actions](https://docs.github.com/en/actions/reference/workflows-and-actions/metadata-syntax#outputs-for-composite-actions)

## 3. `$/` versus `./`

There are two ways to use an action (or reusable workflow) from your own repository:

```yaml
- uses: $/.github/actions/hello   # this repository, at the commit the workflow runs from
- uses: ./.github/actions/hello   # whatever is in the runner's workspace at that path
```

`./` resolves against the **workspace**, so it only works after `actions/checkout`, and runs whatever the workspace contains at that moment (a previous step could have changed it). `$/` always resolves to the repository of the file it appears in, **at the running commit** (the commit this run's workflow file was read from), with no checkout needed. GitHub recommends `$/`, and the lockfile tooling (section 6) can follow `$/` actions but not `./` ones.

A `$/` reference never has an `@ref`.

> actionlint 1.7.12 does not know `$/` yet. The course's `.github/actionlint.yaml` allows it; that is the same "tool is older than the feature" situation as in module 06.

📖 [Using an action in the same repository at the running commit](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#example-using-an-action-in-the-same-repository-as-the-workflow-at-the-running-commit-recommended)

## 4. Reusable workflows

A reusable workflow is a normal workflow file in `.github/workflows/` (no subfolders) with `on: workflow_call`:

```yaml
# .github/workflows/test-package.yml
name: Test a package
on:
  workflow_call:
    inputs:
      working-directory:
        type: string          # typed: string, number or boolean
        required: true
    outputs:
      passed:
        value: ${{ jobs.test.outputs.passed }}   # workflow output <- job output <- step output
permissions:
  contents: read
jobs:
  test:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    outputs:
      passed: ${{ steps.run.outputs.passed }}
    steps: ...
```

Outputs travel up four levels:

```text
step output ──► job output ──► workflow_call output ──► caller: needs.<job>.outputs.<name>
```

The caller uses it as a **job**:

```yaml
jobs:
  api:
    permissions:
      contents: read
    uses: $/.github/workflows/test-package.yml
    with:
      working-directory: packages/api
  report:
    needs: api
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - env:
          PASSED: ${{ needs.api.outputs.passed }}
        run: echo "$PASSED tests passed"
```

Things to know:

- **Permissions:** the calling job's permissions are the ceiling for the called workflow's `GITHUB_TOKEN`. A called job may ask for the same or less. If it asks for more (`contents: write` when the calling job gave `contents: read`), GitHub does not quietly lower it: the run fails to start with an error such as `The nested job 'release' is requesting 'contents: write', but is only allowed 'contents: read'`. Set the permissions on the calling job.
- **Secrets** are not passed unless you pass them: either one by one under `secrets:`, or all with `secrets: inherit`. Pass only what the workflow needs.
- A calling job has no `steps`, `runs-on` or `timeout-minutes`; those belong to the called workflow's jobs.
- **Outputs and matrices:** if you call a reusable workflow from a matrix job, its output is the value from whichever matrix run finished last. When you need each value, use separate jobs.
- Reusable workflows can call other reusable workflows: at most ten levels, counting the top-level caller, and at most 50 unique reusable workflows from one workflow file, nested calls included.
- From another repository: `owner/repo/.github/workflows/file.yml@<sha or tag>`. The lockfile does not cover those calls, so pin them by full SHA.

### Monorepos and required status checks

Module 03 warned that a required check whose workflow is skipped by `paths:` never reports, so the PR waits forever. Monorepos solve it like this: the workflow runs on **every** PR, a light first job `changes` works out which packages changed and publishes booleans, and the heavy jobs (or reusable workflow calls) run only where needed:

```yaml
jobs:
  changes:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    outputs:
      api: ${{ steps.diff.outputs.api }}
    steps: ...                       # compare the PR's files, write api=true/false to $GITHUB_OUTPUT
  api:
    needs: changes
    if: needs.changes.outputs.api == 'true'
    uses: $/.github/workflows/test-package.yml
    with:
      working-directory: packages/api
```

A job skipped by `if:` reports **success**, so a ruleset that requires it is satisfied.

📖 [Reuse workflows](https://docs.github.com/en/actions/how-tos/reuse-automations/reuse-workflows), [Using outputs from a reusable workflow](https://docs.github.com/en/actions/how-tos/reuse-automations/reuse-workflows#using-outputs-from-a-reusable-workflow), [`on.workflow_call` syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#onworkflow_call), [Using conditions to control job execution](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-jobs-with-conditions)

## 5. Why pin actions at all

`uses: actions/checkout@v7` points at a **tag**, and tags can move. If an action's maintainer account is compromised and the tag is repointed at malicious code, every workflow that uses the tag runs it on the next run, with whatever secrets and token permissions it has. This has happened to popular actions. Pinning means: the code that runs is the code someone reviewed.

The old answer was to write commit SHAs into every `uses:` line (`actions/checkout@3d3c42e…  # v7.0.1`). It works, but it is unreadable, does not cover the actions that *your* actions use, and does not notice if the repository behind a name was replaced.

📖 [Secure use reference: using third-party actions](https://docs.github.com/en/actions/reference/security/secure-use#using-third-party-actions)

## 6. Workflow dependency lockfiles

A lockfile, `.github/workflows/actions.lock`, is the `package-lock.json` of your workflows. It records, per workflow, every action it depends on (including the actions those actions use), and for each the tag, the **commit**, and the numeric **owner and repository ids**. A workflow listed in the lockfile is called **onboarded**: for it, the runner runs the locked commit and rejects any action that has no entry.

It is generated by a GitHub CLI extension and never edited by hand:

```bash
gh extension install github/gh-actions-lock
gh actions-lock .github/workflows/m*.yml   # onboard (or update) these workflows
git add .github/workflows/
```

- The tool also **narrows** references: `actions/checkout@v7` becomes `actions/checkout@v7.0.1`. Review the diff.
- Run it again whenever you add, change or **delete** a workflow, and whenever you change a `uses:`. When you delete one (module 08 replaces `m05-description.yml`), a run with file paths does not remove its entry: only a full-directory run prunes deleted workflows, and that would also rewrite the course workflows. So rebuild the lockfile from scratch, which counts as running the tool, not editing by hand: `rm .github/workflows/actions.lock && gh actions-lock .github/workflows/m*.yml`. Check the diff, and remove the file from the `--verify` file list in `m07-lock.yml`, or verify fails on a file that no longer exists.
- CI should fail if you forget to run it: run `gh actions-lock --verify` (online: checks the commits upstream) on every PR. The `github/gh-actions-lock@verify/vX.Y.Z` action does that; pin a `verify/` tag.
- `--verify-local` is an offline coverage check: good for a pre-commit hook, weaker than `--verify`.
- The repository's **Actions permissions** ([module 03, section 2](../03-permissions-and-security/README.md#which-actions-may-run-actions-permissions)) check an onboarded workflow by its locked commits. So it satisfies **Require actions to be pinned to a full-length commit SHA** as it is, but an allowlist entry with a tag (`owner/repo@v1`) no longer matches: use `owner/repo@*`. Keep the SHA option off in this repository, because the `course-*.yml` workflows use tags and are not onboarded.
- Onboarding is **per workflow**. In this repository, onboard only **your** workflows (`m*.yml`): the `course-*.yml` files belong to the course, a full-directory run would rewrite them, and a course update would then break your lockfile. A full-directory `--verify` would also fail on them, so pass your files explicitly.
- `$/` actions are followed, and the actions inside them are locked as written in `action.yml` (action files are never rewritten). `./` actions that use other actions are an error.

From module 08 on, a new hygiene rule checks that all your workflows are onboarded.

📖 [Workflow dependency lockfiles](https://docs.github.com/en/actions/concepts/security/workflow-dependency-lockfiles), [Lock workflow dependencies](https://docs.github.com/en/actions/how-tos/secure-your-work/lock-workflow-dependencies), [gh-actions-lock README](https://github.com/github/gh-actions-lock#readme)

## 7. Dependabot for actions

Pinned versions get old, and old versions miss security fixes. Dependabot opens PRs that bump them, and for onboarded workflows it **regenerates the lockfile entries in the same PR**.

```yaml
# .github/dependabot.yml
version: 2
updates:
  - package-ecosystem: github-actions
    directory: /
    schedule:
      interval: weekly
    groups:
      actions:
        patterns: ["*"]       # one PR for all actions, not one per action
    cooldown:
      default-days: 7         # let a new release age a week before adopting it
```

- `cooldown` is a supply-chain defence too: a malicious release is usually found and pulled within days. Dependabot applies 3 days by default; you can choose more.
- `commit-message.prefix` sets the start of the commit message **and the PR title**. Dependabot adds a colon after a prefix that ends in a letter, a digit, `)` or `]`; end the prefix with a space to get none.
- `exclude-paths` skips files (globs).
- Workflows on Dependabot PRs get a read-only `GITHUB_TOKEN` by default (a `permissions:` block can grant more) and only **Dependabot secrets**, not your Actions secrets. Add a secret a Dependabot run needs under **Settings → Secrets and variables → Dependabot**.

In this repository, `course-check` recognises PR titles starting with `[deps]`: it checks integrity and hygiene, and awards nothing.

📖 [Keeping your actions up to date with Dependabot](https://docs.github.com/en/code-security/how-tos/secure-your-supply-chain/secure-your-dependencies/auto-update-actions), [Dependabot options: `commit-message`](https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference#commit-message--), [`cooldown`](https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference#cooldown-), [`exclude-paths`](https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference#exclude-paths-), [`groups`](https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference#groups--)

## 8. CODEOWNERS

Workflows can hold write tokens and secrets, so changes to `.github/` deserve a review by someone who owns CI. A `CODEOWNERS` file (in `.github/`, the root or `docs/`) maps paths to owners:

```text
# Last matching pattern wins.
*                 @org/developers
/.github/         @org/platform-team
```

GitHub requests a review from the owners automatically, and a ruleset (or branch protection) can **require** their approval. Owners must have write access, or the line is invalid; GitHub lists such errors in the UI and through the API.

In a one-person repository you cannot approve your own PR, so do not make code-owner review required on `results`: the file still documents ownership and gets checked for errors.

📖 [About code owners](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners), [List CODEOWNERS errors](https://docs.github.com/en/rest/repos/repos#list-codeowners-errors)

## 9. CI hygiene

No new rule in this module. Module 08 adds `workflow-locked`.

---

## Tasks

The [`playground/`](playground/) has two small npm packages in `packages/versions` and `packages/tags`, each with its own lockfile and tests.

Submit each task as a PR into `results` titled `[07.N] ...`, as in [module 01](../01-workflow-basics/README.md#how-to-submit-a-task). Several tasks of this module can go in one PR (`[07.1, 07.2] ...`), or the whole module (`[07] ...`); see [How points are credited](../../README.md#how-points-are-credited). In each job, use only the actions that the task names (your `node-project` action already installs Node.js, so no `actions/setup-node` next to it): the hygiene rule `no-extra-actions` ([module 01, section 9](../01-workflow-basics/README.md#9-ci-hygiene-enforced-from-this-module-on)) checks it.

### 07.1 ⭐⭐ A composite action (20 points)

Create `.github/actions/node-project/action.yml`:

- `name`, `description`, `runs.using: composite`;
- input `working-directory` (with a description, required) and input `node-version-file` (default `.nvmrc`, the file in the repository root: like every `with:` path, it is relative to the repository root);
- a setup-node v7 step with an `id`, reading the version file, with the npm cache keyed on the package's `package-lock.json`;
- `npm ci` in the working directory;
- output `node-version` from the setup-node step;
- every `run` step has a `shell`, and no `${{ inputs.* }}` inside a script.

Then create `.github/workflows/m07-composite.yml` on `pull_request` to `results`, with a job `test`:

- a matrix over both package folders: `modules/07-organizing-ci/playground/packages/versions` and `modules/07-organizing-ci/playground/packages/tags`;
- checks out, then calls the action with `uses: $/.github/actions/node-project`, in a step with an `id`, passing the matrix folder as `working-directory`;
- runs `npm test` in that folder;
- maps the action's `node-version` output (`steps.<id>.outputs.node-version`) into `env` and appends it to `$GITHUB_STEP_SUMMARY`, the job summary ([module 01, section 8](../01-workflow-basics/README.md#8-reading-logs-and-debugging)).

<details>
<summary>Hint 1: the cache path</summary>

`cache-dependency-path: ${{ inputs.working-directory }}/package-lock.json`. This is a `with:` value, not a script, so the expression is safe here.
</details>

<details>
<summary>Hint 2: "Required property is missing: shell"</summary>

Composite steps have no default shell. Add `shell: bash` to every `run` step.
</details>

### 07.2 ⭐⭐ A reusable workflow (20 points)

Create `.github/workflows/m07-node-test.yml`, triggered by `workflow_call`:

- input `working-directory`: `type: string`, `required: true`;
- one job that checks out, uses your 07.1 action, runs the package's tests, and exposes the number of passing tests as a job output `passed`, mapped from a step output ([module 02, section 3](../02-contexts-and-expressions/README.md#between-jobs-job-outputs-and-needs));
- workflow output `passed` mapped from that job output.

Then `.github/workflows/m07-ci.yml` on `pull_request` to `results`:

- two jobs, one per package, each calling the reusable workflow with `uses: $/.github/workflows/m07-node-test.yml`, its own `permissions`, and no `secrets: inherit`;
- a third job that `needs` both, maps both `passed` values (`needs.<job>.outputs.passed`) into `env` and appends them to `$GITHUB_STEP_SUMMARY`.

<details>
<summary>Hint 1: counting passing tests</summary>

The packages' `npm test` uses the TAP reporter, which ends with lines like `# pass 3`. Save the output (`npm test | tee tap.txt`) and extract the number with `sed -n 's/^# pass //p' tap.txt`. Since the pipeline's exit code is `tee`'s, add `set -o pipefail` or `shell: bash`: a step with no `shell:` runs `bash -e` without `pipefail` (module 01, section 2).
</details>

<details>
<summary>Hint 2: why not a matrix?</summary>

With a matrix, `needs.<job>.outputs.passed` holds only the value from the matrix run that finished last. Two explicit jobs give you both.
</details>

### 07.3 ⭐⭐ Lockfile, Dependabot and CODEOWNERS (20 points)

1. Create `.github/workflows/m07-lock.yml` on `pull_request` to `results` (no `paths` filter) that checks out with `persist-credentials: false` and runs the verify action `github/gh-actions-lock@verify/vX.Y.Z` (the newest tag whose name starts with `verify/`; Hint 3 shows how to find it) with `args` that contain `--verify` and **your** workflow files.
2. Install the extension and run `gh actions-lock .github/workflows/m*.yml`. Commit the lockfile and the narrowed `uses:` lines. The course workflows stay out.
3. Create `.github/dependabot.yml` for `github-actions` in `/`, with a schedule, one group for all updates, a cooldown of at least 3 days, commit-message prefix `[deps]`, and `exclude-paths` for the course workflows (`.github/workflows/course-*.yml`). No npm updates for the root `package.json`: it belongs to the course.
4. Create `.github/CODEOWNERS` with a rule that makes you the owner of `/.github/`.

The grader checks the lockfile like `--verify-local` does, asks GitHub for CODEOWNERS errors, and waits for a green `m07-lock.yml` run.

<details>
<summary>Hint 1: a list of files as one input</summary>

The verify action splits `args` on whitespace and newlines. A step can collect the files into a multiline output (`list<<EOF` ... `EOF` into `$GITHUB_OUTPUT`), and `args` can combine `--verify` with `${{ steps.<id>.outputs.list }}`. See [module 02, several lines in one output](../02-contexts-and-expressions/README.md#several-lines-in-one-output).
</details>

<details>
<summary>Hint 2: the verify job itself fails with "not-pinned"</summary>

`m07-lock.yml` is a workflow too: run `gh actions-lock` again after creating it. Also check that you did not pass the course workflows to it.
</details>

<details>
<summary>Hint 3: finding the latest verify tag</summary>

`git ls-remote --tags https://github.com/github/gh-actions-lock 'verify/*'`, or the repository's Tags page.
</details>

<details>
<summary>Hint 4: Dependabot and CODEOWNERS do nothing on my PR</summary>

Both read their file from `results`, so they start working after the merge. Then open **Insights → Dependency graph → Dependabot**: it lists `github-actions` and when Dependabot last checked it. **Recent update jobs** shows the runs with their logs, and **Check for updates** starts one now. The runs also appear in the Actions tab as `dynamic/dependabot/dependabot-updates`. A PR requests reviews with the CODEOWNERS file of its base branch, but GitHub shows the file's errors before the merge: open the file on your branch on GitHub, or run `gh api "repos/{owner}/{repo}/codeowners/errors?ref=<your-branch>"`, the same question the grader asks.

📖 [Re-running Dependabot jobs](https://docs.github.com/en/code-security/how-tos/secure-your-supply-chain/manage-your-dependency-security/re-run-dependabot-jobs), [Dependabot on GitHub Actions runners](https://docs.github.com/en/code-security/concepts/supply-chain-security/dependabot-on-actions)
</details>

---

## Practice questions

1. When is a composite action the better choice than a reusable workflow, and when the other way round?
   <details><summary>Answer</summary>Composite: a sequence of steps that runs inside the caller's job, such as tool setup. Reusable workflow: whole jobs with their own runner, permissions, environments or matrix, such as a standard test or deploy pipeline.</details>

2. What is the difference between `uses: $/.github/actions/x` and `uses: ./.github/actions/x`?
   <details><summary>Answer</summary>`$/` is the action from this repository at the running commit, with no checkout needed. `./` is whatever is in the runner's workspace at that path, so it needs a checkout and runs what the workspace holds at that moment.</details>

3. A reusable workflow declares `permissions: contents: write`, and the calling job has `contents: read`. What does the called job get?
   <details><summary>Answer</summary>Nothing: the run fails before the job starts, with "The nested job … is requesting 'contents: write', but is only allowed 'contents: read'". A called workflow may keep or reduce the caller's permissions, never raise them. Give the calling job `contents: write`, or remove the request from the called workflow.</details>

4. Why should you not write `secrets: inherit` by default?
   <details><summary>Answer</summary>It hands every secret the caller can see to the called workflow. Least privilege: pass only the secrets it needs, by name.</details>

5. What does a lockfile protect you from that `@v7` does not?
   <details><summary>Answer</summary>A tag that was moved to different code (for example after an account takeover), transitive actions changing, and a repository with the same name being replaced: it pins commits and repository ids.</details>

6. Why does Dependabot's `cooldown` help security, not only noise?
   <details><summary>Answer</summary>Malicious or broken releases are usually found and pulled within days. Waiting means you are less likely to adopt one.</details>

7. Why onboard only `m*.yml` in this course repository?
   <details><summary>Answer</summary>The course workflows are not yours: onboarding rewrites their `uses:` lines (an integrity violation), and the next course update would make the lockfile stale and break the course checks.</details>

8. What makes a CODEOWNERS line invalid?
   <details><summary>Answer</summary>For example an owner that does not exist or has no write access to the repository, or bad syntax. GitHub shows the errors in the UI and through the CODEOWNERS errors API.</details>

### Quiz (optional, up to 8 bonus points)

The practice questions above earn no points. For points, take the module quiz: 8 questions from a bank of 12, different from the ones above, each with one or more correct answers.

```bash
npm run quiz -- 07
```

Run it in your copy with `gh` logged in, on whatever branch you are on (uncommitted changes are fine). You do **not** create a branch or switch to one: at the end the command shows your score with explanations and asks "Open a PR with these answers? (Y/n)" (Enter = yes). Then it creates its own branch `quiz/07-<time>` from `origin/results` in a temporary folder, writes `progress/quiz/07.json`, pushes it and opens the PR `[07.quiz] Quiz` into `results`, and prints the PR link. Your folder and branches stay as they are. Merge the PR once course-check is green. Retake it as often as you like; the best attempt counts. `npm run quiz -- 07 --practice` tries it without submitting, and `npm run quiz -- 07 --submit` sends your last saved answers: after you answered **n** to "Open a PR with these answers?" (nothing is sent or scored until then), or if the push or the PR failed. Taking the quiz again replaces the saved answers. Details: [Points and levels](../../README.md#points-and-levels).
