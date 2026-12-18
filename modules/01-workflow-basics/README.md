# Module 01: Workflow basics

**Goal:** understand what runs, when and where, and write your first three workflows.

**You will learn:** workflows, events (`push`, `pull_request`, `pull_request_target`, `workflow_dispatch`), jobs, steps, runners, `timeout-minutes`, path filters and `concurrency`.

**Tasks:** 01.1 ⭐ (10), 01.2 ⭐ (10), 01.3 ⭐⭐ (20), then an optional quiz (up to 8 bonus points).

**Playground:** [`playground/`](playground/) holds a tiny module (`sum.mjs`) with tests, a toy linter (`lint.mjs`) and `NOTES.md`. You write no code there in this module: the task 01.3 pipeline lints and tests it. Change any file in it (`NOTES.md` is there for exactly that) to trigger the pipeline, or break a test to watch it fail.

---

## 1. The mental model

GitHub Actions is an event-driven automation system built into GitHub. The whole thing fits in one sentence:

> An **event** happens in your repository → GitHub starts every **workflow** that listens for it → each workflow runs one or more **jobs** → each job runs on a fresh **runner** (a virtual machine) and executes its **steps** in order.

| Concept | What it is | JS analogy |
| --- | --- | --- |
| Workflow | A YAML file in `.github/workflows/` | A `package.json` script, but triggered by events |
| Event | Something that happened: a push, a PR update, a button click | `emitter.on('push', ...)` |
| Job | A set of steps that runs on one machine | One process |
| Step | A shell command (`run`) or a reusable action (`uses`) | One line in that process |
| Runner | The machine that executes a job | A clean virtual machine you get for free |

Two facts that surprise most developers:

- **Jobs run in parallel and share nothing.** Every job starts on a brand-new machine with an empty disk. If job B needs something from job A, you say so explicitly (`needs`, outputs, artifacts; see module 02).
- **Steps in one job share the disk, but not the shell.** A file written in step 1 is there in step 2, but a `cd` or `export` from step 1 is gone.

📖 Docs: [Understanding GitHub Actions](https://docs.github.com/en/actions/get-started/understand-github-actions#the-components-of-github-actions), [Workflows](https://docs.github.com/en/actions/concepts/workflows-and-actions/workflows)

## 2. Anatomy of a workflow file

```yaml
# .github/workflows/ci.yml
name: CI                         # Shown in the Actions tab. Always set it.

on:                              # WHEN: the events this workflow listens for
  pull_request:
    branches: [main]             # only PRs that target main

jobs:                            # WHAT: a map of jobs, keyed by job id
  test:                          # job id: lowercase, used by `needs`
    runs-on: ubuntu-latest       # WHERE: the runner type
    timeout-minutes: 10          # kill the job if it hangs (default: 360!)
    steps:
      - uses: actions/checkout@v7            # an action: clones your repo into the runner
      - name: Show versions                   # optional, makes logs readable
        run: |                                # a shell script (bash on Linux runners)
          node --version
          npm --version
```

A runner starts with **no copy of your code**. That is why almost every job starts with `actions/checkout`.

`uses: owner/repo@ref` runs an action published in another repository. `@v7` is a moving tag that points to the latest 7.x release. In module 07 you will learn why teams lock actions to exact commits.

An optional top-level `run-name` gives each run its own title in the run list, and may use expressions: `run-name: Deploy to ${{ inputs.environment }}`. Without it, a run is named after the commit or PR.

> **YAML traps in workflows**
> - `true` / `false` are booleans; `'true'` is a string. Inputs and expressions compare them differently.
> - A colon followed by a space inside an unquoted value (`run: echo Note: done`) breaks parsing. Quote the value or use a block: `run: |`.
> - Indent with spaces only (2 per level). Tabs are invalid YAML.

📖 Docs: [Workflow syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax), [`run-name`](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#run-name), [`jobs.<job_id>.steps[*].uses`](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idstepsuses), [`jobs.<job_id>.steps[*].run`](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idstepsrun), [actions/checkout](https://github.com/actions/checkout)

## 3. Events

### `push`

Runs when commits are pushed to a branch or a tag. Filter it, or it runs for every branch:

```yaml
on:
  push:
    branches: [main]
```

📖 [`push` event](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#push)

### `pull_request`

Runs when a PR is opened, gets new commits (`synchronize`) or is reopened. Other activity types, such as `edited` or `closed`, need `types:`.

The important detail: the workflow does **not** run on your branch. It runs on a temporary **merge commit** (`refs/pull/N/merge`, where N is the PR number): your branch merged into the target branch. You test what the target branch would look like after the merge. If the PR has a merge conflict, the workflow does not run at all.

For PRs from forks, GitHub gives the workflow a read-only token and no secrets, so a stranger's code cannot steal anything. This is the safe default for CI.

📖 [`pull_request` event](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#pull_request)

### `pull_request_target`

Looks like `pull_request`, but runs the workflow file **as it is on the default branch** (not the version in the PR), with a token that can write and with access to secrets, even for fork PRs. It exists for jobs like labelling PRs that need write access.

It also runs on the latest commit of the PR's **base** branch (hence `_target`), so a plain `actions/checkout` gets the base branch, not the PR's code.

It is dangerous because a common mistake is to check out the PR's code inside it anyway (with `ref:`), which hands the attacker's code your write token and secrets. Module 03 is about exactly that. For now: **use `pull_request` unless you can explain why you need `pull_request_target`.**

📖 [`pull_request_target` event](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#pull_request_target)

### `workflow_dispatch`

Adds a **Run workflow** button in the Actions tab, with optional typed inputs (`string`, `boolean`, `choice`, `number`, `environment`). The button appears only once the workflow file is on the **default branch**. Inside the workflow, read values from the `inputs` context: `inputs.environment`.

```yaml
on:
  workflow_dispatch:
    inputs:
      log_level:
        description: How noisy should the logs be?
        type: choice
        options: [info, debug]
        default: info
```

📖 [`workflow_dispatch` event](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#workflow_dispatch), [`on.workflow_dispatch.inputs`](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#onworkflow_dispatchinputs), [Manually running a workflow](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow)

### `schedule`

Runs a workflow on a timer, written as a 5-field POSIX cron expression, always in **UTC**:

```yaml
on:
  schedule:
    - cron: '0 6 * * 1'   # 06:00 UTC every Monday
  workflow_dispatch:       # so you can test it without waiting a week
```

- It runs only from the workflow file on the **default branch**.
- Start times are not exact: at busy moments (the top of the hour especially) runs can be delayed, or dropped.
- In a public repository, scheduled workflows are disabled automatically after 60 days without repository activity.
- Always add `workflow_dispatch` next to it, to run it by hand.

📖 [`schedule` event](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)

### Never paste values into scripts

An expression like `${{ inputs.reason }}` is replaced with text **before** bash sees the script. If that text contains `"; rm -rf ~; "`, bash runs it. The safe habit, from day one, is to pass values through `env`:

```yaml
- name: Greet
  env:
    REASON: ${{ inputs.reason }}   # expression is evaluated here, as data
  run: echo "Reason: $REASON"      # bash reads a variable; nothing to inject
```

This matters most for text that strangers control, such as PR titles and bodies. Module 03 covers it in depth.

📖 [Secure use reference: script injection](https://docs.github.com/en/actions/reference/security/secure-use#good-practices-for-mitigating-script-injection-attacks)

## 4. Filters: branches and paths

Filters decide whether an event starts the workflow at all. A skipped workflow costs nothing.

```yaml
on:
  pull_request:
    branches: [main]                 # target branch of the PR
    paths:                           # at least one changed file must match
      - 'src/**'
      - '.github/workflows/ci.yml'   # re-run when the workflow itself changes
```

Filters belong to **one event**: they sit under that event's key, and there is no shared filter for the whole `on:`. A workflow that should react to both pushes and pull requests repeats them under each event:

```yaml
on:
  pull_request:
    branches: [main]                 # PRs into main...
    paths: ['src/**']                # ...that change src/
  push:
    branches: [main]                 # pushes to main...
    paths: ['src/**']                # ...that change src/ (written again: push has its own filters)
```

An event listed without filters (`push:` with nothing under it) runs for every branch and every file, even when the other events are filtered. For `pull_request`, `branches` is the PR's **target** branch; for `push`, it is the branch pushed to.

Use `paths` to skip expensive CI for docs-only changes. Be careful: if a path-filtered workflow is a **required** check, a skipped run leaves the PR waiting forever. Module 03 shows how required checks work.

📖 [Branch filters](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#onpull_requestpull_request_targetbranchesbranches-ignore), [Path filters](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#onpushpull_requestpull_request_targetpathspaths-ignore)

## 5. Jobs, `needs` and runners

Jobs start in parallel. `needs` creates an order and a dependency: if `lint` fails, `test` is skipped.

```yaml
jobs:
  lint:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps: [...]
  test:
    needs: lint
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps: [...]
```

`runs-on: ubuntu-latest` picks a GitHub-hosted Linux VM with Node.js, git, the `gh` CLI and many other tools preinstalled. Each job gets a fresh one and it is destroyed afterwards. For public repositories, standard GitHub-hosted runners are free.

📖 [Using jobs](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-jobs#defining-prerequisite-jobs), [`jobs.<job_id>.needs`](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idneeds), [`jobs.<job_id>.runs-on`](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idruns-on), [GitHub-hosted runners](https://docs.github.com/en/actions/reference/runners/github-hosted-runners#supported-runners-and-hardware-resources)

## 6. `timeout-minutes`

The default job timeout is **360 minutes**. A test that waits on a network call that never answers will happily hold a runner for six hours. Set a timeout on every job, a bit above its normal duration. From now on the course enforces this (see "CI hygiene" below).

📖 [`jobs.<job_id>.timeout-minutes`](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idtimeout-minutes)

## 7. `concurrency`

Push three commits to a PR in a minute and you get three CI runs, two of them for outdated code. `concurrency` puts runs into a named group where only one runs at a time:

```yaml
concurrency:
  group: ${{ github.workflow }}-${{ github.head_ref || github.ref }}
  cancel-in-progress: ${{ github.event_name == 'pull_request' }}
```

`${{ ... }}` is an expression, explained in module 02. For now: `github.workflow` is the workflow's name, `github.ref` is the branch or tag that started the run, `a || b` gives `b` when `a` is empty, and `==` compares. Copy the block as it is.

- **`group`** is any string. Include `github.workflow`, or workflow A will cancel workflow B. Include the PR branch (`github.head_ref`, only set on PRs) with a fallback (`github.ref`), or PR #1 will cancel PR #2.
- **`cancel-in-progress: true`** cancels the running one when a new one arrives. Great for PRs, where only the latest commit matters. **Bad for `main`**, where you usually want every commit checked, or for deploys and bots, where cancelling halfway can leave things broken. That is why the expression above cancels only on `pull_request`.
- Without `cancel-in-progress`, a new run waits as `pending` until the running one finishes. Only one run can wait: when another run arrives, the waiting one is cancelled and the newest one waits instead. Module 06 shows how to queue all of them (`queue: max`) for bots that must not skip anything.

📖 [Concurrency concept](https://docs.github.com/en/actions/concepts/workflows-and-actions/concurrency), [Control workflow concurrency](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency), [`concurrency`](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#concurrency)

## 8. Reading logs and debugging

- Open the **Actions** tab, pick the run, pick the job, expand the failed step. Or from a PR: **Checks** tab, or **Details** next to the check.
- **Re-run failed jobs** reruns only what failed.
- If a step is mysterious, re-run with **Enable debug logging**, or set a repository variable `ACTIONS_STEP_DEBUG` to `true`.
- From the terminal: `gh run list`, `gh run view --log-failed`, `gh run watch`.

Two ways for a step to talk back to the GitHub UI, both through plain text:

- **Job summary.** `$GITHUB_STEP_SUMMARY` holds a **file path**. Markdown you append to it (`echo "### Done" >> "$GITHUB_STEP_SUMMARY"`) appears on the run's summary page.
- **Annotations.** A line printed to stdout in a special format, such as `::warning::Slow test` or `::error file=src/app.js,line=12::Missing semicolon`, becomes a warning or error on the run page, and, with `file` and `line`, next to that line in the PR's **Files changed** tab.

```text
step stdout ──"::error file=a.js,line=3::msg"──► annotation on the run and in the PR diff
step ──>> "$GITHUB_STEP_SUMMARY"──────────────► Markdown on the run summary page
```

📖 [Using workflow run logs](https://docs.github.com/en/actions/how-tos/monitor-workflows/use-workflow-run-logs#viewing-logs-to-diagnose-failures), [Enabling debug logging](https://docs.github.com/en/actions/how-tos/monitor-workflows/enable-debug-logging#enabling-step-debug-logging), [`gh run view`](https://cli.github.com/manual/gh_run_view), [Adding a job summary](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-commands#adding-a-job-summary), [Setting an error message](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-commands#setting-an-error-message)

## 9. CI hygiene (enforced from this module on)

Every PR you open also runs a hygiene check over **all** your workflows. The rules grow with the course; older workflows must keep up. In module 01:

1. **actionlint passes.** [actionlint](https://github.com/rhysd/actionlint) is the de facto linter for workflow files: it catches typos in keys, bad expressions and shell bugs (via shellcheck). Install it locally and run `actionlint` before you push; it saves round trips. How to install and run it: [Check workflows locally with actionlint](../../README.md#check-workflows-locally-with-actionlint).
2. **Every workflow has a `name`.**
3. **Every job has `timeout-minutes`** between 1 and 60.

---

## Tasks

### How to submit a task

1. Update `results` and branch off it: `git switch results && git pull && git switch -c task/01.1-hello`.
2. Do the task. Change only your own files: `.github/workflows/m01-*.yml` and `modules/01-workflow-basics/playground/`.
3. Push and open a PR **into `results`** titled `[01.1] <anything>`. The tag in brackets tells the grader which task to check. You may also put several tasks of this module in one PR (`[01.1, 01.2] ...`) or the whole module (`[01] ...`); then all of them must pass. The rules are in [How points are credited](../../README.md#how-points-are-credited).
4. Wait for **course-check**. Open its summary for details; failures show up as annotations. Fix and push until it is green.
5. Merge. The progress bot updates `PROGRESS.md` on `results` a minute later.

A PR merged with a red course-check is not counted.

### 01.1 ⭐ Hello, CI (10 points)

Create `.github/workflows/m01-hello.yml` that:

- has a `name`;
- runs on `pull_request` and on `push`, both only for the `results` branch;
- has one job with the id `hello` on an Ubuntu GitHub-hosted runner, with `timeout-minutes` between 1 and 10;
- checks out the repository with `actions/checkout@v7`;
- prints the Node.js version (`node --version`);
- writes a line of Markdown to the job summary (`$GITHUB_STEP_SUMMARY`).

The grader also waits for your workflow to run on the PR and pass.

<details>
<summary>Hint 1: the job summary</summary>

Section 8 shows the idea. Appending in bash is `>>`, and quote the variable: `>> "$GITHUB_STEP_SUMMARY"`.

📖 [Adding a job summary](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-commands#adding-a-job-summary)
</details>

<details>
<summary>Hint 2: two triggers</summary>

`on:` can be a map with several events, each with its own `branches:` filter.
</details>

<details>
<summary>Hint 3: why does it run twice?</summary>

After merging you will see the workflow run again: the merge itself is a `push` to `results`. That is expected, and it is a common pattern: PRs are checked before the merge, the branch is checked after.
</details>

### 01.2 ⭐ Manual runs with inputs (10 points)

Create `.github/workflows/m01-manual.yml`, a pretend "deploy" you start by hand:

- the only trigger is `workflow_dispatch`, with three inputs:
  - `environment`: `choice` of `staging` or `production`, default `staging`;
  - `dry_run`: `boolean`, default `true`;
  - `reason`: `string`, required;
- `run-name` includes the chosen environment, so the run list reads like "Deploy to production";
- one job with the id `deploy`, `timeout-minutes` between 1 and 10, that prints all three values;
- inputs reach the script through `env`. Writing `${{ inputs.* }}` inside a `run:` script fails the check.

course-check grades this task by reading the file; it does not run the workflow. After merging, open **Actions → your workflow → Run workflow** and try it, or from a terminal: `gh workflow run m01-manual.yml -f environment=production -f reason="First try"`, then `gh run watch`. The button (and `gh workflow run`) only works once the file is on the default branch, which is why this task has no runtime check.

<details>
<summary>Hint 1: run-name</summary>

`run-name` is a top-level key next to `name`, and it may use expressions such as `${{ inputs.environment }}`.

📖 [`run-name`](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#run-name)
</details>

<details>
<summary>Hint 2: booleans</summary>

YAML has real booleans: `default: true` is a boolean, `default: 'true'` is a string. The check wants the boolean.
</details>

<details>
<summary>Hint 3: env per step</summary>

`env:` can sit on the workflow, the job or a single step. The narrower, the better: a step only sees what it needs.

📖 [`jobs.<job_id>.steps[*].env`](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idstepsenv)
</details>

### 01.3 ⭐⭐ A pipeline: needs, path filters, concurrency (20 points)

The folder [`playground/`](playground/) holds a tiny module (`sum.mjs`), its tests and a toy linter (`lint.mjs`). Build a real pipeline for it in `.github/workflows/m01-pipeline.yml`:

- triggers: `pull_request` and `push`, both only for `results`, and only when files under `modules/01-workflow-basics/playground/**` or the workflow file itself (`.github/workflows/m01-pipeline.yml`) change;
- workflow-level `concurrency`: the group name combines the workflow name with the PR branch (or, for a push, the pushed branch), so runs of different workflows or different PRs never cancel each other; cancel in-progress runs **only** for pull requests;
- job `lint` runs `node modules/01-workflow-basics/playground/lint.mjs`;
- job `test` starts only after `lint` succeeds and runs only the playground tests: `node --test "modules/01-workflow-basics/playground/*.test.mjs"`. Keep the quotes, so Node expands the pattern itself. A bare `node --test` searches the **whole repository** and also picks up the course's own checks in `course/checks/`, which fail in this job ([Node test runner docs](https://nodejs.org/api/test.html#running-tests-from-the-command-line));
- both jobs have `timeout-minutes` between 1 and 10.

Because the workflow file itself is in `paths`, the PR that adds it triggers the pipeline. The grader waits for it to pass. Then try the filter: a later PR that changes only files outside `playground/` (a README, for example) should not start the pipeline at all.

Experiment: push two commits quickly and watch the first run get cancelled in the Actions tab.

<details>
<summary>Hint 1: one value or another</summary>

`github.head_ref` is empty outside pull requests. Expressions support `||`, which returns the first non-empty value.

📖 [Expressions: operators](https://docs.github.com/en/actions/reference/workflows-and-actions/expressions#operators)
</details>

<details>
<summary>Hint 2: cancel-in-progress as an expression</summary>

`cancel-in-progress` accepts an expression that evaluates to a boolean. Compare `github.event_name` with a string literal in **single** quotes.
</details>

<details>
<summary>Hint 3: lint fails on my change</summary>

That means the linter works. It rejects trailing spaces and files without a final newline. Read its annotations.
</details>

---

## Practice questions

Answer in your head or on paper first, then open the answer. These questions are for practice and earn no points.

1. Your workflow has two jobs, `build` and `deploy`, with no `needs`. In which order do they run?
   <details><summary>Answer</summary>In parallel, on two separate machines, in no guaranteed order. Use `needs: build` on `deploy` to order them.</details>

2. Step 1 runs `cd app && export MODE=ci`. Step 2 runs `pwd` and `echo $MODE`. What do you see?
   <details><summary>Answer</summary>The workspace root and an empty value. Each step is a new shell process. Files persist between steps, shell state does not. (Module 02 shows `$GITHUB_ENV` for sharing variables.)</details>

3. On a `pull_request` run, which code is checked out by default?
   <details><summary>Answer</summary>A merge commit of the PR branch into the target branch (`refs/pull/N/merge`), so you test the result of the merge, not just your branch.</details>

4. Why is `pull_request` the safe default for CI, compared with `pull_request_target`?
   <details><summary>Answer</summary>`pull_request` runs fork PRs with a read-only token and no secrets. `pull_request_target` runs with the base repository's write token and secrets, so running PR code inside it can leak them.</details>

5. You added `workflow_dispatch` on a feature branch, but there is no **Run workflow** button. Why?
   <details><summary>Answer</summary>The button only appears when the workflow file exists on the default branch.</details>

6. What happens to a job without `timeout-minutes` that hangs?
   <details><summary>Answer</summary>It runs until the default limit of 360 minutes, holding a runner (and on paid plans, your minutes) the whole time.</details>

7. You set `concurrency: { group: ci, cancel-in-progress: true }` in two different workflows. What goes wrong?
   <details><summary>Answer</summary>They share one group, so a run of one workflow cancels a run of the other, and every PR cancels every other PR. Include `github.workflow` and the branch or PR in the group.</details>

8. Why is `cancel-in-progress: true` a bad idea for a workflow that runs on pushes to `main` and deploys?
   <details><summary>Answer</summary>A newer commit would kill a deploy halfway, which can leave the target broken, and some commits would never be checked. Cancel on PRs; queue or let runs finish on `main`.</details>

### Quiz (optional, up to 8 bonus points)

The practice questions above earn no points. For points, take the module quiz: 8 questions from a bank of 12, different from the ones above, each with one or more correct answers.

```bash
npm run quiz -- 01
```

Run it in your copy with `gh` logged in, on whatever branch you are on (uncommitted changes are fine). You do **not** create a branch or switch to one: at the end the command shows your score with explanations and asks "Open a PR with these answers? (Y/n)" (Enter = yes). Then it creates its own branch `quiz/01-<time>` from `origin/results` in a temporary folder, writes `progress/quiz/01.json`, pushes it and opens the PR `[01.quiz] Quiz` into `results`, and prints the PR link. Your folder and branches stay as they are. Merge the PR once course-check is green. Retake it as often as you like; the best attempt counts. `npm run quiz -- 01 --practice` tries it without submitting, and `npm run quiz -- 01 --submit` sends your last saved answers: after you answered **n** to "Open a PR with these answers?" (nothing is sent or scored until then), or if the push or the PR failed. Taking the quiz again replaces the saved answers. Details: [Points and levels](../../README.md#points-and-levels).
