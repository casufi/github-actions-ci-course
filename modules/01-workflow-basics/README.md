# Module 01: Workflow basics

**Goal:** understand what runs, when and where, and write your first three workflows.

**You will learn:** workflows and how to read their YAML, events (`push`, `pull_request`, `pull_request_target`, `workflow_dispatch`), jobs, steps and what they share, multi-line `run: |` scripts, runners, `timeout-minutes`, path filters and `concurrency`.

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

- **Jobs run in parallel and share nothing.** Every job starts on a brand-new machine with an empty disk. If job B needs something from job A, you say so explicitly: `needs` (section 5), job outputs (module 02), artifacts (module 04).
- **Steps in one job share the disk, but not the shell.** A file written in step 1 is there in step 2, but a `cd` or `export` from step 1 is gone. [Steps: what they share and how to pass data](#steps-what-they-share-and-how-to-pass-data) in section 2 explains what carries over and how to pass the rest on.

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
      - name: Show what was cloned            # optional, makes logs readable
        run: |                                # a shell script (bash on Linux runners)
          git log -1 --oneline
          ls
```

An optional top-level `run-name` gives each run its own title in the run list, and may use expressions: `run-name: Deploy to ${{ inputs.environment }}`. Without it, a run is named after the commit or PR.

A runner starts with **no copy of your code**. That is why most jobs start with `actions/checkout`: their steps read or run files from the repository. A job whose steps use none of them needs no checkout.

#### When a job needs `actions/checkout`

Every job starts on a fresh runner with an **empty** working directory. `actions/checkout` clones the repository into it, and nothing else does. So:

- A job needs checkout when one of its steps reads or runs a file from the repository: a script (`node scripts/x.mjs`), tests, `package.json`, a local action (`uses: ./...`).
- A job that only uses contexts and tools does **not** need it: `github.*` (PR data such as `github.event.pull_request.title` included), `inputs.*`, `env`, `vars`, `secrets`, values from another job (`needs.<job>.outputs.*`), `echo`, writing to `$GITHUB_STEP_SUMMARY` or `$GITHUB_OUTPUT`, and the preinstalled `node` or `gh` (without a checkout, `gh` needs `--repo "$GITHUB_REPOSITORY"`). All of these come from GitHub and the runner, not from your files.
- Checkout is per job, not per workflow: in a workflow with two jobs that both read files, both jobs check out. Steps of one job share the clone (below).

Leaving out a checkout that a job does not need makes it faster, and keeps your code away from jobs that hold write tokens (module 03). When you are not sure, look at the job's steps: if none of them names a file of the repository, it needs no checkout. Each task in this course says when a job needs it, and the hygiene rule `no-extra-actions` ([section 9](#9-ci-hygiene-enforced-from-this-module-on)) reports a checkout in a job that needs none.

#### Actions: `uses` and `with`

A step does one of two things: `run:` runs a shell script, and `uses:` runs an **action**, a ready-made step that someone published. One step cannot have both keys. A job has as many steps as it needs, of either kind and in any order, so several `uses` steps in a row are normal:

```yaml
steps:
  - uses: actions/checkout@v7       # an action: clone the repository
  - uses: actions/setup-node@v7     # another action: install Node.js
    with:                           # its inputs, as key: value
      node-version: 24
  - run: npm ci                     # a script
  - run: npm test                   # another script
```

`uses: owner/repo@ref` names an action published in another repository. `@v7` is a moving tag that points to the latest 7.x release. In module 07 you will learn why teams lock actions to exact commits.

`with:` belongs to the `uses` step and passes the action's **inputs**. Every action documents them in two places in its repository:

- the **README** (`https://github.com/<owner>/<repo>`), usually with a "Usage" section and examples;
- **`action.yml`** in the repository root: the exact list of `inputs` (each with a `description`, and a `default` or `required`) and `outputs`. Open it at the tag you use, for example [`actions/setup-node` at `v7`](https://github.com/actions/setup-node/blob/v7/action.yml).

For example, `actions/setup-node` takes `node-version` (the version to install, such as `24`), `node-version-file` (a file to read the version from, such as `.nvmrc`) and `cache` (`npm` to keep npm's downloads between runs). A job needs this action only when a later step runs `node`, `npm` or another tool that uses Node.js. Module 04, [section 1](../04-node-in-ci/README.md#1-choosing-the-nodejs-version) covers them all; the full list is in its [README](https://github.com/actions/setup-node#usage).

An input's value does not have to be typed out: it can be an expression, `${{ ... }}`, that GitHub replaces with a value before the step runs, such as `node-version: ${{ matrix.node }}`. Module 02, [section 1](../02-contexts-and-expressions/README.md#expressions-in-with-and-other-keys) shows how.

An input you leave out takes its default. A misspelt input is not an error: the action ignores it, and the step's log shows only a warning, `Unexpected input(s) ..., valid inputs are [...]`. actionlint reports it before you push, but only for actions and versions it knows, so read that warning in the log too. An action's outputs are read like a step's: give the step an `id` and use `steps.<id>.outputs.<name>` (module 02).

📖 Docs: [Workflow syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax), [`run-name`](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#run-name), [`jobs.<job_id>.steps[*].uses`](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idstepsuses), [`jobs.<job_id>.steps[*].run`](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idstepsrun), [actions/checkout](https://github.com/actions/checkout)

### Reading the YAML: maps, lists and indentation

YAML has no braces or brackets for structure: **indentation** says what belongs to what. Besides plain values, a workflow file uses only two structures:

- a **map** (like a JS object): `key: value` pairs. Keys that start at the same column belong to the same map. A key with nothing after its colon, such as `steps:` or `env:`, holds the more indented lines below it;
- a **list** (like a JS array): each item starts with `- `, a dash and a space.

`steps:` is a list, and every step is a map inside it:

```yaml
steps:
  - uses: actions/checkout@v7            # a dash: step 1 starts
  - name: Show the branch                # a dash: step 2 starts; its first key is name
    if: github.ref == 'refs/heads/main'  # same column as name: still step 2
    env:                                 # env holds a map...
      BRANCH: ${{ github.ref_name }}     # ...so its keys go 2 spaces further in
    # back at the column of name: still step 2
    run: echo "$BRANCH is at $(git rev-parse --short HEAD)"
```

The same data as JSON:

```json
{
  "steps": [
    { "uses": "actions/checkout@v7" },
    {
      "name": "Show the branch",
      "if": "github.ref == 'refs/heads/main'",
      "env": { "BRANCH": "${{ github.ref_name }}" },
      "run": "echo \"$BRANCH is at $(git rev-parse --short HEAD)\""
    }
  ]
}
```

Three rules follow from this:

1. **A dash starts a new step.** One step has one dash, in front of its first key. Do not put a dash in front of `if:` or `run:` of the same step.
2. **All keys of a step start at the same column: the column of the first key after the dash,** two columns to the right of the dash itself.
3. **The order of keys in a step does not matter.** A map has no order, so `if:` before or after `name:` means the same. The usual order reads top to bottom: what the step is (`name`, `id`), when it runs (`if`), then what it does: `uses` followed by its `with`, or `env` followed by `run`. `run` goes last because it is often a long block.

Common mistakes, and what actionlint says about them:

```yaml
# ✗ A dash in front of if: starts a second step. The first step now has only a name.
  - name: Show the branch
  - if: github.ref == 'refs/heads/main'
    run: echo "On main"
# actionlint: step must run script with "run" section or run action with "uses" section

# ✗ Keys at the column of the dash, not of name: they are no longer inside the step.
  - name: Show the branch
  if: github.ref == 'refs/heads/main'
  run: echo "On main"
# actionlint: could not parse as YAML: did not find expected '-' indicator

# ✗ A key indented further than its neighbours: YAML reads it as part of the value above.
  - name: Show the branch
    if: github.ref == 'refs/heads/main'
      run: echo "On main"
# actionlint: could not parse as YAML: mapping values are not allowed in this context

# ✗ The keys under env: are not indented, so they belong to the step, and env is empty.
  - name: Greet
    env:
    GREETING: Hello
    run: echo "$GREETING"
# actionlint: unexpected key "GREETING" for step to run shell command
```

A missing space breaks things too: `-name: x` is a key called `-name`, not a list item, and `name:x` is plain text, not a key. A YAML error is often reported on a line next to the mistake rather than on it, so look a line or two above and below as well.

Your editor helps. With a YAML or GitHub Actions extension, the breadcrumb bar above the file shows where the cursor is, for example `jobs › report › steps › 2 › if`: the `if` of the step at index 2, which is the third step, because the editor counts from 0. If a key shows up under the wrong step, its indentation is wrong. Indentation guides (the thin vertical lines) show which keys line up.

> **Other YAML traps in workflows**
> - `true` / `false` are booleans; `'true'` is a string. Inputs and expressions compare them differently.
> - A colon followed by a space inside an unquoted value (`run: echo Note: done`) breaks parsing. Quote the value or use a block: `run: |`.
> - Indent with spaces only (2 per level). Tabs are invalid YAML.

📖 Docs: [About YAML syntax for workflows](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#about-yaml-syntax-for-workflows), [`jobs.<job_id>.steps`](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idsteps), [Learn YAML in Y minutes](https://learnxinyminutes.com/docs/yaml/) (linked from the GitHub docs), [YAML spec: collections](https://yaml.org/spec/1.2.2/#21-collections)

### A step's `name` and `id`

Both keys are optional, and a step may have both, one of them, or neither. They do different jobs:

```yaml
- name: Choose the release channel   # for people: the label in the run log
  id: channel                        # for the workflow: steps.channel.outputs.*
  run: echo "value=beta" >> "$GITHUB_OUTPUT"
- run: npm ci                        # no name: the log shows "Run npm ci"
```

| | `name` | `id` |
| --- | --- | --- |
| Who reads it | People: the step's label in the job's step list and log | The workflow: `steps.<id>.outputs.*`, `steps.<id>.outcome` (module 02) |
| Without it | GitHub shows `Run <first line of run>`, or `Run <action>@<ref>` for a `uses` step | Nothing can refer to the step |
| Rules | Any text; expressions are allowed | Letters, digits, `-` and `_`, starting with a letter or `_`; unique within the job, ignoring case. actionlint checks both |
| Changing it later | Free | Update every `steps.<id>` that uses it |

When to add them:

- A `name` helps where the command does not explain itself: a multi-line script, or a step you will look for in a long log. A short `run: npm ci` reads fine as "Run npm ci" without one. Naming every step is a common team style, never a requirement.
- An `id` belongs only on a step that something refers to. An unused `id` is noise, and course-check asks for an `id` wherever a task needs one.

📖 [`jobs.<job_id>.steps[*].name`](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idstepsname), [`jobs.<job_id>.steps[*].id`](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idstepsid), [`steps` context](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#steps-context)

### Steps: what they share and how to pass data

The steps of a job run one after another on the same runner, in the same working directory (its path is in `$GITHUB_WORKSPACE`). So `actions/checkout` does not serve only the step after it: it clones the repository into that directory once, and every later step of the job sees those files. The same goes for any file a step writes:

```yaml
steps:
  - uses: actions/checkout@v7      # the repository is now in the working directory
  - run: wc -l README.md           # so a later step can read its files
  - run: date -u > started-at.txt  # one step writes a file...
  - run: cat started-at.txt        # ...and the next step reads it
```

What a step does **not** pass on is its shell. Every `run` starts a new shell process, so variables, `export`, `cd` and aliases from one step are gone in the next. GitHub gives you other ways to pass these things on:

| You want to pass on | To a later step of the same job | To another job |
| --- | --- | --- |
| A file | Nothing to do: it stays in the working directory. | Upload it with `actions/upload-artifact`, download it with `actions/download-artifact` (module 04). |
| An environment variable | Append `NAME=value` to the file whose path is in `$GITHUB_ENV`. Every **later** step of the job gets `$NAME`. | No direct way: send the value as a job output (next row). |
| A value for an expression, such as in `if:` or `with:` | Give the step an `id` and append `name=value` to `$GITHUB_OUTPUT`. Later steps read `${{ steps.<id>.outputs.name }}`. | Map the step output to a job output. The other job lists this job in `needs` and reads `${{ needs.<job_id>.outputs.name }}` (module 02). |
| The current directory (`cd`) | Set `working-directory:` on a `run` step, or `defaults.run.working-directory` for all `run` steps (module 04). | Each job starts in its own new working directory. |

```yaml
steps:
  - id: meta
    run: |
      echo "BUILD_KIND=ci" >> "$GITHUB_ENV"     # later steps get $BUILD_KIND
      echo "label=nightly" >> "$GITHUB_OUTPUT"  # later steps get steps.meta.outputs.label
  - env:
      LABEL: ${{ steps.meta.outputs.label }}    # the expression goes to env, not into the script
    run: echo "kind=$BUILD_KIND label=$LABEL"   # prints kind=ci label=nightly
```

`${{ }}` is an expression, the subject of module 02. The second step passes the output to the script through `env:` instead of writing `${{ }}` into `run:`; [Never paste values into scripts](#never-paste-values-into-scripts) in section 3 explains why. Module 02 also covers these environment files and job outputs in detail; for now it is enough to know they exist.

**One step or several?** The rule of thumb is one step per operation. Install, lint, test and build are different operations, so give each its own step. The log then shows each one under its own name, and when one fails, you see at once which one it was. Each step can also have its own `if:`, `env:`, `timeout-minutes` or `continue-on-error`. Several commands belong in one step when together they do one thing, such as printing one report:

```yaml
- name: Show tool versions
  run: |
    node --version
    npm --version
    git --version
```

**What `|` means.** The `|` belongs to YAML, not to the shell. It starts a *literal block*: all the lines indented under it become one text value, and their line breaks are kept. The runner saves that text to a temporary script file and runs it, so a `run: |` block is an ordinary shell script with one command per line, like a `.sh` file. Its sibling `>` *folds* the lines into one, joined by spaces: the three commands above would turn into the single command `node --version npm --version git --version`. In `run:`, use `|`.

**Why there is no `&&`.** When a step sets no `shell:`, Linux and macOS runners run the script file as `bash -e {0}` (`{0}` is the file's path). The `-e` option (the same as `set -e`) stops the script at the first command that fails, and the step fails with it. That is what `node --version && npm --version && git --version` would do by hand, so the `&&` is not needed.

> **The pipeline trap.** The exit code of a pipeline `a | b` is the exit code of its **last** command, and that is all `-e` looks at. In `npm test | tee test.log`, `tee` succeeds, so failing tests leave the step green. Put `set -o pipefail` on the first line of the script, or set `shell: bash` on the step (or once for all steps with `defaults.run.shell`). An explicit `shell: bash` runs `bash --noprofile --norc -eo pipefail {0}`, which includes `pipefail`; the default with no `shell:` is only `bash -e`.

📖 Docs: [Default environment variables](https://docs.github.com/en/actions/reference/workflows-and-actions/variables#default-environment-variables) (`GITHUB_WORKSPACE`), [Environment files](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-commands#environment-files), [Setting an environment variable](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-commands#setting-an-environment-variable), [Setting an output parameter](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-commands#setting-an-output-parameter), [`jobs.<job_id>.steps[*].shell`](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idstepsshell), [`defaults.run.shell`](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#defaultsrunshell), [YAML literal style](https://yaml.org/spec/1.2.2/#812-literal-style)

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

Looks like `pull_request`, but runs in the context of your repository's **default branch**: the workflow file is the one on the default branch (not the version in the PR), and the run's commit (`GITHUB_SHA`) is the latest commit of the default branch, whatever branch the PR targets. So a plain `actions/checkout` gets the default branch, not the PR's code. The run has a token that can write and access to secrets, even for fork PRs. It exists for jobs like labelling PRs that need write access.

In public repositories on github.com, `pull_request_target` runs are **blocked by default** since December 2, 2026: a workflow using it runs only if an Actions event policy (repository, organization or enterprise settings) explicitly allows it. This course never needs it.

It is dangerous because a common mistake is to check out the PR's code inside it anyway (with `ref:`), which hands the attacker's code your write token and secrets. Module 03 is about exactly that. For now: **use `pull_request` unless you can explain why you need `pull_request_target`.**

📖 [`pull_request_target` event](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#pull_request_target), [Changelog: `pull_request_target` uses the default branch](https://github.blog/changelog/2025-11-07-actions-pull_request_target-and-environment-branch-protections-changes/), [Changelog: `pull_request_target` blocked by default](https://github.blog/changelog/2026-11-02-pull_request_target-blocked-by-default-december-2)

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

Runs a workflow on a timer, written as a 5-field POSIX cron expression, in **UTC** unless you add a `timezone`:

```yaml
on:
  schedule:
    - cron: '0 6 * * 1'   # 06:00 UTC every Monday
  workflow_dispatch:       # so you can test it without waiting a week
```

`timezone:` next to `cron:` takes an IANA name, such as `timezone: Europe/Kyiv`; the cron time is then local time there, daylight saving included.

- It runs only from the workflow file on the **default branch**.
- Start times are not exact: at busy moments (the top of the hour especially) runs can be delayed, or dropped.
- In a public repository, scheduled workflows are disabled automatically after 60 days without repository activity.
- Always add `workflow_dispatch` next to it, to run it by hand.

📖 [`schedule` event](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule), [`on.schedule` (with `timezone`)](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#onschedule)

### Never paste values into scripts

An expression like `${{ inputs.reason }}` is replaced with text **before** bash sees the script. If that text contains `"; rm -rf ~; "`, bash runs it. The safe habit, from day one, is to pass values through `env`:

```yaml
- name: Greet
  env:
    REASON: ${{ inputs.reason }}   # expression is evaluated here, as data
  run: echo "Reason: $REASON"      # bash reads a variable; nothing to inject
```

Quotes around the expression do not help. `run: echo '${{ inputs.reason }}'` breaks as soon as the value itself contains `'`, and `run: echo ${{ toJSON(inputs.reason) }}` only wraps the value in double quotes, inside which bash still runs `$(...)`. In every case the value is part of the script's text; through `env` it never is.

This matters most for text that strangers control, such as PR titles and bodies. Module 03 covers it in depth.

📖 [Script injections](https://docs.github.com/en/actions/concepts/security/script-injections#understanding-the-risk-of-script-injections), [Secure use reference: script injection](https://docs.github.com/en/actions/reference/security/secure-use#good-practices-for-mitigating-script-injection-attacks)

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

- **`group`** is any string. Include `github.workflow`, or workflow A will cancel workflow B. Include the PR branch (`github.head_ref`, only set on PRs) with a fallback (`github.ref`), or PR #1 will cancel PR #2. Do not include a value that is different for every run, such as `github.run_id` (the run's unique number): then every run is alone in its group and nothing is ever cancelled.
- **`cancel-in-progress: true`** cancels the running one when a new one arrives. Great for PRs, where only the latest commit matters. **Bad for `main`**, where you usually want every commit checked, or for deploys and bots, where cancelling halfway can leave things broken. That is why the expression above cancels only on `pull_request`.
- Without `cancel-in-progress`, a new run waits as `pending` until the running one finishes. Only one run can wait: when another run arrives, the waiting one is cancelled and the newest one waits instead. Module 06 shows how to queue all of them (`queue: max`) for bots that must not skip anything.

📖 [Concurrency concept](https://docs.github.com/en/actions/concepts/workflows-and-actions/concurrency), [Control workflow concurrency](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency), [`concurrency`](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#concurrency), [`github` context: `github.run_id`, `github.head_ref`](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#github-context)

## 8. Reading logs and debugging

- Open the **Actions** tab, pick the run, pick the job, expand the failed step. Or from a PR: **Checks** tab, or **Details** next to the check.
- **Re-run failed jobs** reruns the failed jobs and the jobs that depend on them (`needs`), not the whole workflow.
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
4. **No extra actions** (rule `no-extra-actions`). In a task's workflow, each job uses only the actions (`uses:`) that the task names for it. When the task names none for a job, that job has only `run:` steps. There are two exceptions:
   - `actions/setup-node` is also fine in any job for which the course expects `node` scripts or `npm`, even if the task does not mention it. Two cases do not count: task 01.1, which only prints the preinstalled version, and module 07, where your own `node-project` action installs Node.js;
   - your own actions from this repository (`uses: ./...` or `uses: $/...`, module 07) are not checked, and neither are workflows that belong to no task.

   Every action costs time in each run, and it is someone else's code running next to your token. The check's message names the job, the extra action and the actions that the job may use.

   > Before course version 1.8.0, task 01.1 asked for a checkout that its job did not use. If your `m01-hello.yml` still has it, delete that step. Your points stay.

---

## Tasks

### How to submit a task

1. Update `results` and branch off it: `git switch results && git pull && git switch -c task/01.1-hello`.
2. Do the task. Change only your own files: `.github/workflows/m01-*.yml` and `modules/01-workflow-basics/playground/`. In each job, use only the actions that the task names ([section 9](#9-ci-hygiene-enforced-from-this-module-on), `no-extra-actions`).
3. Push and open a PR **into `results`** titled `[01.1] <anything>`. The tag in brackets tells the grader which task to check. You may also put several tasks of this module in one PR (`[01.1, 01.2] ...`) or the whole module (`[01] ...`); then all of them must pass. The rules are in [How points are credited](../../README.md#how-points-are-credited).
4. Wait for **course-check**. Open its summary for details; failures show up as annotations. Fix and push until it is green.
5. Merge. The progress bot updates `PROGRESS.md` on `results` a minute later.

A PR merged with a red course-check is not counted.

### Testing what happens after the merge

Your PR shows the runs of the `pull_request` event. Some of what you build runs only later, or only from the workflow file on the default branch (`results` in your copy):

- **`push` to `results`** runs after the merge, because the merge is a push to `results`. You can see it before the merge with the trick below.
- **`pull_request` with `types: [closed]`** (the bots of 06.4 and 08.3) runs when the PR is merged. Before the merge, run the script part locally with the environment variables set by hand.
- **`workflow_run`, `workflow_dispatch` and `schedule`** run only from the file on the default branch. GitHub cannot run them before the merge; check them right after it.
- **Dependabot** reads `dependabot.yml` from the default branch, and **CODEOWNERS** review requests come from the file on the PR's base branch. Before the merge, course-check and actionlint check the files.

**The push path before the merge.** Add your task branches to the `push` filter for a while, next to `results`:

```yaml
branches: [results, 'task/**']
```

Push that commit. Each push to your branch now starts the workflow twice: once for `pull_request` (on the PR's merge commit) and once for `push` (on your branch). Check in the push run that the steps meant for pushes ran and the PR-only ones were skipped. Then take `'task/**'` out and push again, **before you merge**. course-check does not catch the extra pattern, and left in, it runs the workflow twice for every task PR from then on.

**Finding the push run.** In the **Actions** tab, pick your workflow in the list on the left, then open the **Event** filter above the runs and choose `push` (the **Branch** filter narrows it to your branch). The line under each run's title tells the two kinds apart: a PR run reads `Pull request #17 synchronize by <you>`, a push run reads `Commit 1a2b3c4 pushed by <you>`, and its title is the commit message. From a terminal: `gh run list --workflow <file>.yml --event push`. If there is no push run at all, the filter did not match: check that the pattern sits under `push:`, not `pull_request:`, that it matches your branch name, and, for a workflow with `paths:`, that the push changed a matching file.

**Right after the merge.** Find the run in the Actions tab, or with `gh run list --workflow <file>.yml --limit 3`; for a failed run, `gh run view <run-id> --log-failed` prints the failed steps. If it failed:

- **Re-run jobs** replays the same event on the same commit, so with the same workflow file. That helps when the cause was outside the file (a missing secret or variable, an App that is not installed, a ruleset), not when the file has a bug.
- A bug in the file needs a new PR. Once a `workflow_dispatch` workflow is on the default branch, you can run your branch's version of it before merging the fix: `gh workflow run <file>.yml --ref <your-branch>`.
- A task proven after the merge (06.4, 08.3, 08.4) stays pending, not failed. The next merged PR that names the task is checked again.

📖 [Events that trigger workflows](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows), [Re-running workflows and jobs](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/re-run-workflows-and-jobs), [`gh workflow run`](https://cli.github.com/manual/gh_workflow_run)

### 01.1 ⭐ Hello, CI (10 points)

Create `.github/workflows/m01-hello.yml` that:

- has a `name`;
- runs on `pull_request` and on `push`, both only for the `results` branch;
- has one job with the id `hello` on an Ubuntu GitHub-hosted runner, with `timeout-minutes` between 1 and 10;
- prints the Node.js version (`node --version`; Node.js is preinstalled on the runner);
- writes a line of Markdown to the job summary (`$GITHUB_STEP_SUMMARY`, [section 8](#8-reading-logs-and-debugging));
- uses no actions, not even a checkout: neither step reads a file of the repository ([When a job needs `actions/checkout`](#when-a-job-needs-actionscheckout)). An extra action fails the hygiene check ([section 9](#9-ci-hygiene-enforced-from-this-module-on)). Task 01.3 is where you need a checkout.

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

After merging you will see the workflow run again: the merge itself is a `push` to `results`. That is expected, and it is a common pattern: PRs are checked before the merge, the branch is checked after. To see the push run before you merge, see [Testing what happens after the merge](#testing-what-happens-after-the-merge).
</details>

### 01.2 ⭐ Manual runs with inputs (10 points)

Create `.github/workflows/m01-manual.yml`, a pretend "deploy" you start by hand:

- the only trigger is `workflow_dispatch`, with three inputs:
  - `environment`: `choice` of `staging` or `production`, default `staging`;
  - `dry_run`: `boolean`, default `true`;
  - `reason`: `string`, required;
- `run-name` includes the chosen environment, so the run list reads like "Deploy to production";
- one job with the id `deploy`, `timeout-minutes` between 1 and 10, that prints all three values. It reads no repository files, so it needs no checkout ([When a job needs `actions/checkout`](#when-a-job-needs-actionscheckout));
- inputs reach the script through `env`. Writing `${{ inputs.* }}` inside a `run:` script fails the check.

course-check grades this task by reading the file; it does not run the workflow. After merging, open **Actions → your workflow → Run workflow** and try it, or from a terminal: `gh workflow run m01-manual.yml -f environment=production -f reason="First try"`, then `gh run watch`. The button (and `gh workflow run`) only works once the file is on the default branch, which is why this task has no runtime check. When you change the workflow later, `gh workflow run m01-manual.yml --ref <your-branch> ...` runs your branch's version before that PR is merged.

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
- workflow-level `concurrency` ([section 7](#7-concurrency)): the group name combines the workflow name (`github.workflow`) with the PR branch (or, for a push, the pushed branch), so runs of different workflows or different PRs never cancel each other; cancel in-progress runs **only** for pull requests: `cancel-in-progress` is an expression that compares `github.event_name` with `'pull_request'` (Hint 2), not a plain `true` or `false`;
- job `lint` runs `node modules/01-workflow-basics/playground/lint.mjs`. Both jobs run files from the repository, so each of them starts with its own checkout;
- job `test` starts only after `lint` succeeds and runs only the playground tests: `node --test "modules/01-workflow-basics/playground/*.test.mjs"`. Keep the quotes, so Node expands the pattern itself. A bare `node --test` searches the **whole repository** and also picks up the course's own checks in `course/checks/`, which fail in this job ([Node test runner docs](https://nodejs.org/api/test.html#running-tests-from-the-command-line));
- both jobs have `timeout-minutes` between 1 and 10.

Because the workflow file itself is in `paths`, the PR that adds it triggers the pipeline. The grader waits for it to pass. Then try the filter: a later PR that changes only files outside `playground/` (a README, for example) should not start the pipeline at all.

**Try it (optional, course-check does not check this):** push two commits quickly and watch the first run get cancelled in the Actions tab.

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

<details>
<summary>Hint 4: trying the push path, a run was cancelled or waits</summary>

If you add `'task/**'` to the `push` filter to see the push run before the merge ([Testing what happens after the merge](#testing-what-happens-after-the-merge)), the push run and the PR run get the same concurrency group: the PR's branch and the pushed branch are the same branch. Whichever starts second either cancels the first (a PR run may cancel) or waits for it (a push run may not). That is your group working as designed. Remove the pattern again before you merge.
</details>

---

## Practice questions

Answer in your head or on paper first, then open the answer. These questions are for practice and earn no points.

1. Your workflow has two jobs, `build` and `deploy`, with no `needs`. In which order do they run?
   <details><summary>Answer</summary>In parallel, on two separate machines, in no guaranteed order. Use `needs: build` on `deploy` to order them.</details>

2. Step 1 runs `cd app && export MODE=ci`. Step 2 runs `pwd` and `echo $MODE`. What do you see?
   <details><summary>Answer</summary>The workspace root and an empty value. Each step is a new shell process. Files persist between steps, shell state does not. (Section 2 shows `$GITHUB_ENV` for passing variables on.)</details>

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
