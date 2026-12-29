# Module 02: Contexts, expressions and data flow

**Goal:** make workflows decide things: run a step only sometimes, compute a value once and use it elsewhere, test across versions and operating systems.

**You will learn:** contexts (`github`, `env`, `vars`, `secrets`, `steps`, `needs`, `matrix`...), expressions and status functions, `if` on jobs and steps, step and job outputs, `$GITHUB_ENV`, env scopes, secrets and variables, matrix builds.

**Tasks:** 02.1 ⭐ (10), 02.2 ⭐⭐ (20), 02.3 ⭐⭐ (20), then an optional quiz (up to 8 bonus points).

**Playground:** [`playground/`](playground/) holds `platform.mjs` with tests and a `package.json`. You write no code there: task 02.2 reads the `version` from `package.json`, and task 02.3 runs the tests in a matrix. Change it freely to experiment.

---

## 1. Expressions and contexts

`${{ ... }}` is an **expression**. GitHub evaluates it before the step runs and replaces it with the result. Expressions read **contexts**: objects that describe the run.

| Context | What is in it | Example |
| --- | --- | --- |
| `github` | The event and the run: event name, ref, SHA, repository, actor, the full webhook payload in `github.event` | `github.event.pull_request.number` |
| `env` | Variables you set with `env:` at workflow, job or step level | `env.NODE_ENV` |
| `vars` | Configuration variables from repository settings (plain text) | `vars.GREETING` |
| `secrets` | Encrypted secrets from repository settings | `secrets.NPM_TOKEN` |
| `inputs` | Inputs of `workflow_dispatch` or a reusable workflow | `inputs.environment` |
| `steps` | Outputs and results of earlier steps **in the same job** that have an `id` | `steps.meta.outputs.version` |
| `needs` | Outputs and results of jobs this job `needs` | `needs.build.outputs.version` |
| `matrix` | The current matrix combination | `matrix.node` |
| `runner` | The machine: OS, temp dir | `runner.os` |

**Which commit is `github.sha`?** It depends on the event that started the run:

| Event | `github.sha` (and `$GITHUB_SHA`, the same value as an environment variable) |
| --- | --- |
| `push` | The commit you pushed: the one you see at the top of `git log` on that branch. |
| `pull_request` | **Not** the last commit of your PR branch. GitHub makes a temporary merge commit, "your PR branch merged into the target branch", and the run tests that, so you see the result as it will be **after** the merge (module 01, section 3). This commit exists only on GitHub, under `refs/pull/<PR number>/merge`; you never created it, so it is not in your local `git log`. |

To get the latest commit you pushed to the PR (the newest commit on the branch you want to merge, shown at the top of `git log` on that branch), use `github.event.pull_request.head.sha`. It is your own commit, not the temporary test commit in `GITHUB_SHA`, which is thrown away and never reaches the base branch. What reaches the base branch depends on how you merge: **Create a merge commit** keeps your commits, `head.sha` included, with the same SHAs, and adds a new merge commit on top; **squash** and **rebase** create new commits with different SHAs.

**What is in `github.ref`?** The full name of the branch or tag that started the run, with its prefix: `refs/heads/main` for a push to the branch `main`, `refs/tags/v1.0.0` for the tag `v1.0.0`, and `refs/pull/<PR number>/merge`, the temporary merge commit above, for a `pull_request` run. That is why a condition "only on main" is written `github.ref == 'refs/heads/main'`, not `github.ref == 'main'`. The short name without the prefix (`main`, `v1.0.0`) is in `github.ref_name`.

📖 [`github` context: `github.ref` and `github.ref_name`](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#github-context), [`pull_request` event: `GITHUB_SHA` and `GITHUB_REF`](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#pull_request), [`push` event](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#push)

Not every context is available everywhere: each key of a workflow (`if:`, `runs-on:`, `env:`, `with:`...) allows only some contexts in its expressions. Two examples:

- `secrets` is not allowed in `if:`. `if: secrets.TOKEN != ''` is an error; practice question 3 at the end of this module shows the way around it.
- `steps` is not allowed in a job's `runs-on:`. `runs-on: ${{ steps.pick.outputs.os }}` is an error: `runs-on` chooses the machine the job runs on, so it is read before the job starts, when none of its steps has run yet and the `steps` context is still empty. `matrix` is allowed there, because the matrix is known before the job starts (section 5).

The docs have a table, [context availability](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#context-availability), that lists the contexts each key allows.

A handy trick while learning: dump a context to the log.

```yaml
- env:
    EVENT: ${{ toJSON(github.event) }}
  run: echo "$EVENT"
```

📖 [Contexts reference](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#available-contexts), [Default environment variables](https://docs.github.com/en/actions/reference/workflows-and-actions/variables#default-environment-variables), [Context availability](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#context-availability), [`github` context](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#github-context)

### Expressions in `with:` and other keys

An expression is not only for `if:`. You can write `${{ ... }}` as the **value** of most keys: a job's `name`, `runs-on` and `timeout-minutes`, values under `env:`, and the inputs of an action under a step's `with:` ([module 01, section 2](../01-workflow-basics/README.md#actions-uses-and-with)). GitHub evaluates the expression before the step runs, so the action receives only the result, a plain value, exactly as if you had typed it:

```yaml
- uses: actions/setup-node@v7
  with:
    node-version: ${{ vars.NODE_VERSION || '24' }}   # a repository variable (section 4), or 24
- run: node --version
- run: echo "$PR_TITLE"
  env:
    PR_TITLE: ${{ github.event.pull_request.title }} # text from the event, for the script below it
```

- Only the value can be an expression. The key (`node-version`, `PR_TITLE`) is always written out.
- A value can mix text and expressions: `name: Tests on ${{ runner.os }}`.
- Each key allows only some contexts. `with:` allows almost all of them, `matrix`, `steps`, `vars` and `secrets` included; `runs-on` does not allow `steps`. The [context availability](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#context-availability) table lists them per key.
- Most actions receive a `with:` value as data, so text from the event is safe there. An input that is itself code is not: module 03 shows one, `actions/github-script`'s `script:`. A `run:` script is code too: pass such text through `env:` and read `"$PR_TITLE"` ([module 01, section 3](../01-workflow-basics/README.md#never-paste-values-into-scripts)).

📖 [Expressions](https://docs.github.com/en/actions/reference/workflows-and-actions/expressions), [`jobs.<job_id>.steps[*].with`](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idstepswith), [Context availability](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#context-availability)

### Operators and functions

Expressions support `==`, `!=`, `<`, `<=`, `>`, `>=`, `&&`, `||`, `!` and parentheses. Strings use **single** quotes. Comparisons of strings ignore case: `'refs/heads/main' == 'REFS/HEADS/MAIN'` is `true`, so on a push to `main` ([`github.ref`](#1-expressions-and-contexts) is `refs/heads/main`) `github.ref == 'REFS/HEADS/MAIN'` is true too.

`a || b` returns `a` if it is truthy, else `b`. It is the standard way to write a fallback: `${{ vars.GREETING || 'Hello' }}`. Empty string, `0`, `null` and `false` are falsy.

Useful functions: `contains(list_or_string, x)`, `startsWith`, `endsWith`, `format('{0}-{1}', a, b)`, `join`, `toJSON`, `fromJSON` (turn a JSON string from an output into an object, or a string into a number/boolean), `hashFiles('**/package-lock.json')` (used for cache keys), and `case(cond1, val1, ..., default)` for picking one of several values.

📖 [Literals](https://docs.github.com/en/actions/reference/workflows-and-actions/expressions#literals), [Operators](https://docs.github.com/en/actions/reference/workflows-and-actions/expressions#operators), [Functions](https://docs.github.com/en/actions/reference/workflows-and-actions/expressions#functions)

## 2. `if`: running jobs and steps conditionally

```yaml
jobs:
  deploy:
    if: github.ref == 'refs/heads/main'       # job-level
    steps:
      - if: github.event_name == 'push'        # step-level
        run: ./deploy.sh
```

`if:` is always an expression, so you may leave out `${{ }}`. Keep it out unless the condition starts with `!`: YAML treats a leading `!` as a tag, not as part of the condition, so `if: !cancelled()` does not work. Write `if: ${{ !cancelled() }}`, or quote the whole condition: `if: '!cancelled()'`.

### Status check functions

By default a step runs only if every step before it succeeded. That default is `success()`. The others change it:

| Function | Runs when |
| --- | --- |
| `success()` | Everything before succeeded (default) |
| `failure()` | Something before failed. Use it for "notify on failure" or "upload logs". |
| `always()` | Always, even if cancelled. Use it sparingly: it also runs when you press Cancel. |
| `cancelled()` | The run was cancelled |

`!cancelled()` is often a better "always": it runs after failures but respects a Cancel.

A job that was **skipped** by its `if` counts as success for required checks. That is how you skip draft PRs without running CI on every work-in-progress push. One trap: marking a draft **ready for review** is the `ready_for_review` activity type, which is not in the default `types` (`opened`, `synchronize`, `reopened`). Without it, nothing runs when the PR becomes ready, the skipped result stays green on the head commit, and the PR can be merged untested. A workflow that skips drafts should list `types: [opened, synchronize, reopened, ready_for_review]`.

📖 [`jobs.<job_id>.if`](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idif), [`jobs.<job_id>.steps[*].if`](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idstepsif), [Status check functions](https://docs.github.com/en/actions/reference/workflows-and-actions/expressions#status-check-functions), [Using conditions to control job execution](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-jobs-with-conditions)

## 3. Passing data around

Remember the model: steps of a job share a disk but not a shell; jobs share nothing. To move data, GitHub gives each step **environment files**: files whose paths are in variables such as `$GITHUB_OUTPUT` and `$GITHUB_ENV`. You append `name=value` lines to them, and GitHub reads them after the step.

### Between steps: `$GITHUB_OUTPUT` and `$GITHUB_ENV`

```yaml
- id: meta                                   # an id makes outputs addressable
  run: |
    echo "version=1.2.3" >> "$GITHUB_OUTPUT"  # -> steps.meta.outputs.version
    echo "BUILD_KIND=ci" >> "$GITHUB_ENV"     # -> $BUILD_KIND in every later step
- env:
    VERSION: ${{ steps.meta.outputs.version }}
  run: echo "$VERSION $BUILD_KIND"
```

`$GITHUB_OUTPUT` creates named, explicit outputs; prefer it. `$GITHUB_ENV` is convenient but invisible: a later reader cannot see where a variable came from.

Both reach **only the later steps of the same job**. Another job runs on another runner and never sees them. To hand a value to another job, publish a step output as a job output (next subsection). Also, an expression cannot read a shell variable: `${{ $VERSION }}` is an error, because `${{ }}` is evaluated by GitHub before any shell runs. Expressions read contexts, such as `steps.<id>.outputs.version`.

📖 [Setting an output parameter](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-commands#setting-an-output-parameter), [Setting an environment variable](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-commands#setting-an-environment-variable)

### Several lines in one output

`name=value` ends at the end of the line. For a value of several lines, write `name<<MARKER`, then the lines, then the marker again on a line of its own. You choose the marker (the docs call it a *delimiter*); `EOF` is only a habit:

```yaml
- id: tools
  run: |
    {
      echo "versions<<EOF"     # the value of "versions" starts on the next line...
      node --version
      npm --version
      echo "EOF"               # ...and ends before the line that is exactly EOF
    } >> "$GITHUB_OUTPUT"
- env:
    VERSIONS: ${{ steps.tools.outputs.versions }}   # two lines
  run: echo "$VERSIONS"
```

`{ ...; } >> file` sends the output of all the commands between the braces to the file, so you do not repeat `>>` on every line. `$GITHUB_ENV` accepts the same format.

A fixed marker is fine here, because you know what `node` and `npm` print. When the text comes from other people it is not: [module 03, section 3](../03-permissions-and-security/README.md#environment-files-are-an-injection-point-too) shows the attack and the fix.

📖 [Multiline strings](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-commands#multiline-strings)

### Reading a value from a file

Values often live in a file of the repository: the version in `package.json`, the Node.js version in `.nvmrc`. A step reads such a value after a checkout (the file must be on the runner), with a tool the runner already has, and turns it into an output:

```yaml
- uses: actions/checkout@v7
- id: pkg
  run: |
    name=$(node -p "require('./package.json').name")   # read a field of the root package.json
    echo "name=$name" >> "$GITHUB_OUTPUT"                # -> steps.pkg.outputs.name
```

- `node -p "<expression>"` runs JavaScript and prints the result, and `require()` of a `.json` file parses it. Node.js is preinstalled on GitHub-hosted runners. A nested field works the same way: `require('./package.json').engines.node`.
- The path is relative to the step's working directory: the repository root, unless the step sets `working-directory` (module 04). A file deeper in the repository is `./path/to/package.json`.
- `jq`, a JSON tool, is preinstalled too: `jq -r .name package.json`. `-r` prints the raw text, without JSON quotes.
- A plain text file such as `.nvmrc` needs no parser: `version=$(cat .nvmrc)`.
- Assign to a variable first, then write the output. In `echo "name=$(node -p ...)"` a failing `node` goes unnoticed, because the line's exit code is `echo`'s. On a line of its own, `name=$(...)` fails the step (the default shell is `bash -e`, module 01, section 2).
- A missing field is not an error: `node -p` prints `undefined` and `jq -r` prints `null`. When the value matters, test it, for example `[[ "$name" != undefined ]]`.

📖 [Node.js `-p`](https://nodejs.org/api/cli.html#-p---print-script), [jq manual](https://jqlang.org/manual/), [Software installed on GitHub-hosted runners](https://github.com/actions/runner-images#available-images)

### Between jobs: job outputs and `needs`

For a value, the only way between jobs is a chain of three links: a step writes `$GITHUB_OUTPUT`, the job lists it under `outputs:`, and a job that `needs` it reads `needs.<job>.outputs.<name>`. `$GITHUB_ENV` is not part of it.

```yaml
jobs:
  prepare:
    outputs:
      version: ${{ steps.meta.outputs.version }}   # publish a step output as a job output
    steps:
      - id: meta
        run: echo "version=1.2.3" >> "$GITHUB_OUTPUT"
  report:
    needs: prepare
    steps:
      - env:
          VERSION: ${{ needs.prepare.outputs.version }}
        run: echo "$VERSION"
```

```text
step (id: meta) >> $GITHUB_OUTPUT ──► job outputs: steps.meta.outputs.version ──► job with needs: prepare reads needs.prepare.outputs.version
```

Outputs are strings, capped at 1 MB per job. For files, use artifacts (module 04). Outputs that contain a secret are dropped, not passed.

📖 [Passing information between jobs](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/pass-job-outputs), [`jobs.<job_id>.outputs`](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idoutputs), [`needs` context](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#needs-context)

## 4. `env`, variables and secrets

`env:` can be set on the workflow, a job or a step. When the same name is set at several levels, the step's value wins over the job's, and the job's over the workflow's. Set variables as narrowly as you can: a step should see only what it needs.

**Variables** (`vars`) and **secrets** (`secrets`) are both set in **Settings → Secrets and variables → Actions**.

| | Variables | Secrets |
| --- | --- | --- |
| For | Non-sensitive config: a URL, a feature flag | Tokens, passwords, keys |
| Visible after saving | Yes | Never; can only be replaced |
| In logs | Printed as is | Replaced with `***` |
| In `if:` | Allowed | **Not allowed**: map to `env`, then test `env.X != ''` |
| In fork PRs (`pull_request`) | **Empty** | **Empty** (except `GITHUB_TOKEN`) |

A secret that is not set evaluates to an empty string, so workflows can make optional integrations safe:

```yaml
env:
  SLACK_WEBHOOK: ${{ secrets.SLACK_WEBHOOK }}
steps:
  - if: env.SLACK_WEBHOOK != ''
    run: ./notify.sh
```

Masking is a safety net, not a guarantee: a secret that is transformed (base64, split, JSON-encoded) is not recognised. If you generate a sensitive value at runtime, mask it yourself with `echo "::add-mask::$VALUE"`.

📖 [Using secrets](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets#using-secrets-in-a-workflow), [About secrets](https://docs.github.com/en/actions/concepts/security/secrets#automatically-redacted-secrets), [Using variables](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-variables), [`vars` context](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#vars-context), [Masking a value](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-commands#masking-a-value-in-a-log), [`env`](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#env)

## 5. Matrix builds

A matrix runs one job definition many times with different values: the standard way to test a library on several Node.js versions or operating systems.

```yaml
jobs:
  test:
    name: Node ${{ matrix.node }} on ${{ matrix.os }}
    runs-on: ${{ matrix.os }}
    strategy:
      fail-fast: false            # default true: one failure cancels the rest
      matrix:
        os: [ubuntu-latest]
        node: [22, 24]
        include:                  # add an extra combination
          - os: macos-latest
            node: 24
```

- The matrix runs one job for every combination of its lists; each of these jobs is called a **cell**. In the example, `os` has 1 value and `node` has 2, so 1 × 2 = 2 cells (Ubuntu with Node.js 22 and 24), and `include` adds a third: macOS with Node.js 24. Three jobs in total.
- `include` adds a new combination when its values do not fit an existing one (as here), or adds extra keys to existing combinations when they do. `exclude` removes combinations.
- `fail-fast: true` (the default) saves minutes but hides information: you see only the first failure. For test matrices, `false` is usually what you want.
- Each cell reads its own values from the `matrix` context: `${{ matrix.node }}`, `${{ matrix.os }}`. Use them anywhere an expression is allowed ([section 1](#expressions-in-with-and-other-keys)): the job's `name` and `runs-on` above, `env:`, or an action's input under `with:`.
- `max-parallel` limits how many cells run at once.
- Test the versions you promise to support (for example, every Node.js LTS line still in maintenance), not every version that exists.

📖 [Running variations of jobs](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/run-job-variations), [`strategy.matrix`](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idstrategymatrix), [`matrix.include`](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idstrategymatrixinclude), [`strategy.fail-fast`](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idstrategyfail-fast), [Node.js release schedule](https://nodejs.org/en/about/previous-releases)

## 6. CI hygiene

No new rules in this module. The module 01 rules still apply to every workflow.

---

## Tasks

Submit each task as a PR into `results` titled `[02.N] ...`, as in [module 01](../01-workflow-basics/README.md#how-to-submit-a-task). Several tasks of this module can go in one PR (`[02.1, 02.2] ...`), or the whole module (`[02] ...`); see [How points are credited](../../README.md#how-points-are-credited). In each job, use only the actions that the task names, plus `actions/setup-node` where the job runs `node` or `npm`: the hygiene rule `no-extra-actions` ([module 01, section 9](../01-workflow-basics/README.md#9-ci-hygiene-enforced-from-this-module-on)) checks it.

### 02.1 ⭐ Conditions with if (10 points)

Create `.github/workflows/m02-conditions.yml`, on `pull_request` and `push` for `results`, with one job `report` (timeout 10 minutes or less). It reads no repository files, so it needs no checkout ([module 01](../01-workflow-basics/README.md#when-a-job-needs-actionscheckout)). The job:

- **skips draft pull requests** with a job-level `if` on `github.event.pull_request.draft` (it must still run on pushes; [section 2](#2-if-running-jobs-and-steps-conditionally));
- has a step that runs only on `pull_request` and one that runs only on `push`: each `if` compares `github.event_name` with the event's name (`github.event_name == 'push'`);
- has a step with `if: failure()` and a step with `if: always()` ([Status check functions](#status-check-functions));
- maps an optional secret `DEMO_TOKEN` into `env` and runs one step **only when it is set**: that step's `if` tests `env.DEMO_TOKEN`, because `secrets` cannot appear in `if` ([section 4](#4-env-variables-and-secrets));
- maps a repository variable `GREETING` into `env` too, with a fallback value in the same expression (`vars.GREETING || '<fallback>'`, [Operators and functions](#operators-and-functions)), so the workflow works whether or not the variable exists, and prints it from there. The check looks for the fallback in an `env:` block, not in a `run:` script: values reach scripts through `env` ([module 01, section 3](../01-workflow-basics/README.md#never-paste-values-into-scripts)).

**Try it (optional, course-check does not check this).** These experiments show what your conditions do. Add a `DEMO_TOKEN` secret and a `GREETING` variable (**Settings → Secrets and variables → Actions**, or `gh secret set DEMO_TOKEN --repo <your-user>/my-ci-course` and `gh variable set GREETING --body "Hello" --repo <your-user>/my-ci-course`; without `--repo` these two commands do not use [your default repository](../../README.md#1-make-your-own-copy)), re-run the workflow (**Re-run jobs** on the run page, or push a commit), and compare the runs: the step gated on `DEMO_TOKEN` now runs, and `GREETING` shows your value instead of the fallback. To see masking, print the secret in that step for a moment (`echo "$DEMO_TOKEN"`): the log shows `***`. Remove the line afterwards. To see the draft condition, turn your PR into a draft (`gh pr ready --undo`) and push a commit: the job is skipped. Turning the PR into a draft and back starts nothing by itself, because `converted_to_draft` and `ready_for_review` are not default `types`, and **Re-run jobs** replays the old event, in which the PR was not a draft. In a real project, add `ready_for_review` to the `types` (section 2).

<details>
<summary>Hint 1: skip drafts, but not pushes</summary>

On a `push` event, `github.event.pull_request` does not exist, so `.draft` is `null`, which is falsy. Think about what `!github.event.pull_request.draft` evaluates to on a push. You may still want to make the intent explicit with `github.event_name`.
</details>

<details>
<summary>Hint 2: optional secret</summary>

```yaml
env:
  DEMO_TOKEN: ${{ secrets.DEMO_TOKEN }}
```

Then compare `env.DEMO_TOKEN` with an empty string in `if`.
</details>

<details>
<summary>Hint 3: how do I see the push path before the merge?</summary>

Your PR only shows `pull_request` runs; the `push` run comes when you merge. To see it earlier, add your task branches to the `push` filter for a while, `branches: [results, 'task/**']`, and push ([module 01](../01-workflow-basics/README.md#testing-what-happens-after-the-merge) explains the trick). Find the push run with the **Event** filter → `push` on the workflow's page in the Actions tab, or `gh run list --workflow m02-conditions.yml --event push`; its line reads `Commit ... pushed by`, not `Pull request #N`. In that run, check what your job-level `if`, the two event steps and the secret step did. Then remove `'task/**'` and push again before you merge.
</details>

<details>
<summary>Hint 4: how do I see the failure() step run?</summary>

In a green run the `failure()` step is always skipped, because nothing before it failed. To see it run, add a step that fails on purpose (`run: exit 1`) somewhere **before** it, and push. Look at a run where the job is not skipped: the PR run once the PR is ready for review, or the push run from Hint 3. In that run, the failing step is red, the steps after it without a status function are skipped, the `failure()` and `always()` steps run, and the whole job is red. Then delete the failing step and push again: course-check also waits for your workflow to pass, so it stays red while that step is there.

📖 [Status check functions](https://docs.github.com/en/actions/reference/workflows-and-actions/expressions#status-check-functions)
</details>

### 02.2 ⭐⭐ Outputs between steps and jobs (20 points)

Create `.github/workflows/m02-outputs.yml`, on `pull_request` and `push` for `results`, with two jobs whose ids are `prepare` and `report`:

- **`prepare`** checks out the code, then in a step with an `id`:
  - reads `version` from `modules/02-contexts-and-expressions/playground/package.json` ([open it](playground/package.json)) and writes it to `$GITHUB_OUTPUT` ([section 3](#between-steps-github_output-and-github_env)). Write that full path in the script: the check looks for it there, so a `cd` or `working-directory` with a shorter path fails;
  - writes `short_sha`, the short form of the run's commit SHA (`github.sha`; on a PR this is the temporary merge commit from section 1, which is fine here), to `$GITHUB_OUTPUT`. Let git choose the length, as `git log --oneline` does: the job already has a checkout. The check does not count the characters;
  - writes one more variable to `$GITHUB_ENV`, and uses it in a later step **of `prepare`**. This part is only practice with `$GITHUB_ENV` inside one job: it never reaches `report`, and the two values travel to `report` only as job outputs (section 3);
- **`prepare`** publishes both values as job outputs `version` and `short_sha`, mapped from `steps.<id>.outputs` ([Between jobs](#between-jobs-job-outputs-and-needs)).
- **`report`** needs `prepare`, maps both outputs (`needs.prepare.outputs.version` and `needs.prepare.outputs.short_sha`) into `env`, and appends them to `$GITHUB_STEP_SUMMARY`, the job summary ([module 01, section 8](../01-workflow-basics/README.md#8-reading-logs-and-debugging)), for example `v1.4.2 (abc1234)`. It reads no files, so it needs no checkout: the values arrive through `needs`.

Both jobs: timeout 10 minutes or less.

<details>
<summary>Hint 1: reading JSON in a shell step</summary>

Section 3, [Reading a value from a file](#reading-a-value-from-a-file), shows the tools. Mind the path: the file is in the playground, not in the repository root.
</details>

<details>
<summary>Hint 2: a short SHA</summary>

After the checkout, the run's commit is `HEAD`, and `git rev-parse --short HEAD` prints its short form. Git picks a length that is unique among the commits it has (at least 7), so it is safer than a fixed cut. `actions/checkout` fetches only the run's commit by default (`fetch-depth: 1`), so in CI that is usually 7; with the full history (`fetch-depth: 0`) it is the same length `git log --oneline` shows. Without a checkout, the commit is still in the `GITHUB_SHA` environment variable, and bash can take a fixed-length substring with `${VAR::7}`.

📖 [`git rev-parse --short`](https://git-scm.com/docs/git-rev-parse#Documentation/git-rev-parse.txt---shortlength), [Default environment variables](https://docs.github.com/en/actions/reference/workflows-and-actions/variables#default-environment-variables)
</details>

<details>
<summary>Hint 3: the output is empty in the next job</summary>

Three links must line up: the step `id`, the step output name in `$GITHUB_OUTPUT`, and the `outputs:` map on the job. A typo anywhere gives an empty string, not an error. Print `toJSON(needs)` in `report` to see what arrived.
</details>

### 02.3 ⭐⭐ Matrix builds (20 points)

The [`playground/`](playground/) has a small module with tests. Create `.github/workflows/m02-matrix.yml`:

- triggers: `pull_request` and `push` for `results`, only when `modules/02-contexts-and-expressions/playground/**` or the workflow file itself (`.github/workflows/m02-matrix.yml`) change;
- job `test` with a matrix ([section 5](#5-matrix-builds)): `node` = 22, 24, 26 on `os` = `ubuntu-latest`, **plus** one extra combination added with `include`: `windows-latest` with Node.js 26;
- `fail-fast: false`;
- `runs-on` and the job `name` use the matrix values;
- checkout (the tests are files of the repository), then `actions/setup-node@v7` installs the cell's Node.js version: give the step `with: node-version: ${{ matrix.node }}`, an expression as the value of the action's `node-version` input ([section 1, expressions in `with:`](#expressions-in-with-and-other-keys); how `uses` and `with` work: [module 01](../01-workflow-basics/README.md#actions-uses-and-with); all setup-node inputs: [module 04, section 1](../04-node-in-ci/README.md#1-choosing-the-nodejs-version)); then run only the playground tests: `node --test "modules/02-contexts-and-expressions/playground/*.test.mjs"` (a bare `node --test` searches the whole repository and picks up the course's own checks);
- `timeout-minutes` of 15 or less.

This workflow should add four checks to the PR, one per cell.

<details>
<summary>Hint 1: include</summary>

An `include` entry whose keys do not match any existing combination is added as a new combination.

📖 [Expanding or adding matrix configurations](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/run-job-variations#expanding-or-adding-matrix-configurations)
</details>

<details>
<summary>Hint 2: Windows</summary>

On Windows the default shell is PowerShell, not bash. A simple `node --test "path/*.test.mjs"` works in both, because Node.js expands the glob itself.
</details>

---

## Practice questions

1. Where is `${{ }}` evaluated, and what does bash receive?
   <details><summary>Answer</summary>On GitHub's side, before the step starts. Bash receives the script with the result pasted in as text, which is why untrusted values must go through `env`.</details>

2. A step must run after a failed test step to upload logs, but not when you press Cancel. What `if` do you write?
   <details><summary>Answer</summary>`if: failure()` (only after a failure), or `if: ${{ !cancelled() }}` (after success or failure). `always()` would also run on cancel.</details>

3. Why can you not write `if: secrets.TOKEN != ''`, and what do you do instead?
   <details><summary>Answer</summary>The `secrets` context is not available in `if`. Map the secret to `env` at job or step level and test `env.TOKEN != ''`.</details>

4. Job `report` reads `needs.prepare.outputs.version` and gets an empty string, with no error. Name two likely causes.
   <details><summary>Answer</summary>The job does not declare `outputs.version` (or maps the wrong step id), the step has no `id` or writes a different name to `$GITHUB_OUTPUT`, or `report` does not list `prepare` in `needs`.</details>

5. When should you prefer `$GITHUB_OUTPUT` over `$GITHUB_ENV`?
   <details><summary>Answer</summary>Almost always: outputs are named and referenced explicitly (`steps.id.outputs.x`), so readers can trace where a value comes from. `$GITHUB_ENV` silently changes the environment of all later steps.</details>

6. A PR from a fork runs your `pull_request` workflow. What is the value of `secrets.NPM_TOKEN`?
   <details><summary>Answer</summary>An empty string. Secrets other than `GITHUB_TOKEN` are not passed to workflows triggered from forks.</details>

7. A matrix of 3 Node versions × 2 OSes, plus one `include` entry with a new OS. How many jobs, and what does `fail-fast: true` do when one fails?
   <details><summary>Answer</summary>7 jobs. With `fail-fast: true`, the first failure cancels the other in-progress and queued cells.</details>

8. What does `${{ vars.REGION || 'eu-west-1' }}` evaluate to when the variable is not defined?
   <details><summary>Answer</summary>`'eu-west-1'`. An undefined variable is an empty string, which is falsy, so `||` returns the right side.</details>

### Quiz (optional, up to 8 bonus points)

The practice questions above earn no points. For points, take the module quiz: 8 questions from a bank of 12, different from the ones above, each with one or more correct answers.

```bash
npm run quiz -- 02
```

Run it in your copy with `gh` logged in, on whatever branch you are on (uncommitted changes are fine). You do **not** create a branch or switch to one: at the end the command shows your score with explanations and asks "Open a PR with these answers? (Y/n)" (Enter = yes). Then it creates its own branch `quiz/02-<time>` from `origin/results` in a temporary folder, writes `progress/quiz/02.json`, pushes it and opens the PR `[02.quiz] Quiz` into `results`, and prints the PR link. Your folder and branches stay as they are. Merge the PR once course-check is green. Retake it as often as you like; the best attempt counts. `npm run quiz -- 02 --practice` tries it without submitting, and `npm run quiz -- 02 --submit` sends your last saved answers: after you answered **n** to "Open a PR with these answers?" (nothing is sent or scored until then), or if the push or the PR failed. Taking the quiz again replaces the saved answers. Details: [Points and levels](../../README.md#points-and-levels).
