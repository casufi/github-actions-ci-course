# Module 04: Node.js in CI

**Goal:** run Node.js in CI the way mature projects do (reproducible installs, fast caches), and write Node.js scripts that behave like good CI citizens: clear exit codes, annotations, outputs and tests.

**You will learn:** `actions/setup-node`, `.nvmrc`, `npm ci` and lockfiles, dependency caching and its security, Node.js scripts for CI (ESM, `node:fs`, `process.env`, `process.argv`, exit codes), `node:test` with reporters and coverage thresholds, and artifacts.

**Tasks:** 04.1 ⭐ (10), 04.2 ⭐⭐ (20), 04.3 ⭐⭐ (20), then an optional quiz (up to 8 bonus points).

**Playground:** [`playground/`](playground/) is a small npm project: one dependency (`semver`), `src/bump.mjs` and files with TODO comments. From this module on you write code in the playground: `.nvmrc` (04.1), `scripts/check-todos.mjs` (04.2) and tests in `test/` (04.3). Do not change `src/bump.mjs`.

You know Node.js. This module is only about what changes when the code runs on a CI runner instead of your laptop.

---

## 1. Choosing the Node.js version

GitHub-hosted runners come with some Node.js preinstalled, but which one changes over time. Never rely on it. `actions/setup-node` installs exactly what you ask for:

```yaml
- uses: actions/setup-node@v7
  with:
    node-version-file: .nvmrc   # one source of truth for laptops and CI
    # or: node-version: 26      # a major, a full version, or 'lts/*'
```

Keep the version in a file (`.nvmrc`, `.node-version`, or `package.json` `engines`/`volta`) so that `nvm use`, your editor and CI agree. A matrix (module 02) is the exception: there the version comes from `matrix.node`.

**What the action does.** `actions/setup-node` reads the version you asked for, takes that Node.js from the runner's tool cache or downloads it, and puts it first on `PATH`, so every later `node` and `npm` in the job is that version. With `cache:` it also restores npm's download cache at the start and saves it in a post step at the end of the job (section 3). It is an ordinary action: the inputs go under `with:` ([module 01, section 2](../01-workflow-basics/README.md#actions-uses-and-with)), and its [`action.yml`](https://github.com/actions/setup-node/blob/v7/action.yml) lists them all. The ones this course uses:

| Input | What it does | Used in |
| --- | --- | --- |
| `node-version` | The version to install: a major (`26`), a full version (`26.1.0`), a range, or an alias such as `lts/*` | 02.3, with `${{ matrix.node }}` |
| `node-version-file` | A file to read the version from: `.nvmrc`, `.node-version`, `package.json` and others. The path is from the repository root | 04.1, 07.1 |
| `cache` | The package manager whose download cache to restore and save: `npm`, `yarn` or `pnpm` | 04.1, 07.1 (section 3) |
| `cache-dependency-path` | The lockfile the cache key is built from, when it is not in the repository root | 04.1, 07.1 (section 3) |
| `package-manager-cache` | `false` switches off the automatic npm cache | 08.3 (section 3) |

Give one of `node-version` and `node-version-file`: with both, the action uses `node-version` and logs a warning. The action also has outputs, read with `steps.<id>.outputs.<name>`: `node-version` (the version it installed, which 07.1 uses) and `cache-hit`.

📖 [setup-node usage](https://github.com/actions/setup-node#usage), [setup-node `action.yml`](https://github.com/actions/setup-node/blob/v7/action.yml), [Node version file](https://github.com/actions/setup-node/blob/main/docs/advanced-usage.md#node-version-file), [Building and testing Node.js](https://docs.github.com/en/actions/tutorials/build-and-test-code/nodejs#specifying-the-nodejs-version)

## 2. `npm ci`, not `npm install`

| | `npm install` | `npm ci` |
| --- | --- | --- |
| Reads | `package.json`, may update the lockfile | `package-lock.json` only |
| Lockfile out of sync | Rewrites it | **Fails** |
| Existing `node_modules` | Reuses | Deletes and reinstalls |

CI must test what you committed, so CI uses `npm ci`. A failing `npm ci` usually means someone changed `package.json` without committing the updated lockfile: a bug caught, not a CI problem.

📖 [`npm ci`](https://docs.npmjs.com/cli/commands/npm-ci), [Installing dependencies](https://docs.github.com/en/actions/tutorials/build-and-test-code/nodejs#installing-dependencies)

## 3. Caching dependencies

Downloading packages on every run is slow. `setup-node` can cache npm's **download cache** (`~/.npm`, not `node_modules`), keyed by the hash of your lockfile:

```yaml
- uses: actions/setup-node@v7
  with:
    node-version-file: .nvmrc
    cache: npm
    cache-dependency-path: packages/app/package-lock.json   # when the lockfile is not in the root
```

How caches work, in short:

- A cache has a **key**. Same key, cache hit; otherwise a miss, and the cache is saved at the end of the job. Keys usually include `hashFiles('**/package-lock.json')`, so a dependency change produces a new key.
- **Scope:** a run can restore caches from its own branch and from the default branch; a PR run also from its base branch. Caches written by PR runs stay with that PR. A run on `pull_request` `types: [closed]` (a bot after the merge) is still a `pull_request` run in that PR's scope (`refs/pull/<n>/merge`), whatever branch it checks out, so it can restore caches that the PR's own runs wrote. That is why the post-merge bots in this course turn the cache off.
- **Security:** anything restored from a cache is untrusted input. To prevent **cache poisoning**, runs triggered by low-trust events (`pull_request_target`, `issue_comment`, `workflow_run`...) can read but not write default-branch caches. For jobs that hold write tokens or secrets, consider not using a cache at all. Leaving out `cache:` is not always enough: `setup-node` also caches npm **automatically** when `package.json` names npm in `packageManager` or `devEngines.packageManager`. `package-manager-cache: false` switches that automatic cache off. The course's progress bot sets no `cache:` and `package-manager-cache: false`, so it never restores a cache.

For anything that is not a package manager, use `actions/cache` directly.

📖 [Caching packages data](https://github.com/actions/setup-node#caching-global-packages-data), [Dependency caching reference](https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching#cache-key-matching), [Restrictions for accessing a cache](https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching#restrictions-for-accessing-a-cache), [Cache access for low-trust triggers](https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching#cache-access-for-low-trust-workflow-triggers), [actions/cache](https://github.com/actions/cache)

## 4. Working directories

In a monorepo, or in this course's playgrounds, the project is not in the repository root:

```yaml
jobs:
  build:
    defaults:
      run:
        working-directory: packages/app   # applies to every `run` step in this job
    steps:
      - uses: actions/checkout@v7          # `uses` steps ignore it; give paths from the root
      - run: npm ci                        # runs in packages/app
```

📖 [`defaults.run`](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#defaultsrun), [`jobs.<job_id>.defaults.run`](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_iddefaultsrun)

## 5. Node.js scripts for CI

Shell is fine for three lines. Past that, a Node.js script is easier to read, test and run locally. Some conventions make a script a good CI citizen.

**ESM and built-ins only.** Use `.mjs` (or `"type": "module"`), `node:`-prefixed imports, and no dependencies when you can: the script then runs right after checkout, before or without `npm ci`.

```js
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';

const { values, positionals } = parseArgs({ options: { strict: { type: 'boolean' } }, allowPositionals: true });
const here = import.meta.dirname;               // the script's folder, Node.js 20.11+
```

**Input:** arguments via `process.argv` / `util.parseArgs`, configuration via `process.env`. In a workflow, pass values through `env:` (module 03).

**Exit codes** are how CI knows what happened:

| Code | Meaning (convention) |
| --- | --- |
| `0` | Success, even if there were warnings |
| `1` | The check failed (the thing you are checking is wrong) |
| `2` | Usage error (wrong arguments, missing input): the script was called wrongly |

Prefer setting `process.exitCode = 1` and letting the script finish over `process.exit(1)`, which can cut off output that has not been flushed. An uncaught exception exits with `1` anyway.

**Output:** results on stdout, diagnostics on stderr. To talk to the runner, write the same workflow commands you used from bash:

```js
console.log(`::warning file=${file},line=${line}::TODO without an issue`);   // annotation in the PR diff
appendFileSync(process.env.GITHUB_OUTPUT, `count=${n}\n`);                     // step output
appendFileSync(process.env.GITHUB_STEP_SUMMARY, '| a | b |\n| - | - |\n');     // job summary
```

The course engine in [`course/lib/actions.mjs`](../../course/lib/actions.mjs) wraps these in about 20 lines. The `@actions/core` package does the same with more features; for small scripts, the built-in version is enough.

📖 [`process.argv`](https://nodejs.org/docs/latest/api/process.html#processargv), [`process.env`](https://nodejs.org/docs/latest/api/process.html#processenv), [`process.exitCode`](https://nodejs.org/docs/latest/api/process.html#processexitcode), [`util.parseArgs`](https://nodejs.org/docs/latest/api/util.html#utilparseargsconfig), [`import.meta.dirname`](https://nodejs.org/docs/latest/api/esm.html#importmetadirname), [fs Promises API](https://nodejs.org/docs/latest/api/fs.html#promises-api), [Workflow commands: setting a warning](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-commands#setting-a-warning-message)

## 6. `node:test`

Node.js has a complete test runner built in: no Jest, no Mocha, no install time.

```js
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { bump } from '../src/bump.mjs';

describe('bump', () => {
  test('minor resets the patch', () => {
    assert.equal(bump('1.2.3', 'minor'), '1.3.0');
  });
  test('rejects unknown types', () => {
    assert.throws(() => bump('1.2.3', 'huge'), RangeError);
  });
});
```

- `node --test` with no arguments searches the **whole current folder**, subfolders included, for test files (names like `*.test.mjs`, or files in a `test/` folder; the docs list the patterns). Run it from the project folder, or pass files or quoted globs (`node --test "test/*.test.mjs"`): from the repository root it would also pick up the course's own checks.
- `mock.fn()`, `mock.method()` and `mock.timers` cover most mocking needs.
- **Reporters:** `spec` (readable), `tap`, `dot`, `junit` (for tools and test-report UIs), `lcov` (coverage). Several can run at once. Give each `--test-reporter` its own `--test-reporter-destination`, in the same order:

```bash
node --test \
  --test-reporter=spec --test-reporter-destination=stdout \
  --test-reporter=junit --test-reporter-destination=junit.xml
```

- **Coverage:** `--experimental-test-coverage` collects it; `--test-coverage-lines=90` (and `-branches`, `-functions`) make the run **fail** below a threshold. `--test-coverage-include`/`-exclude` choose the files. It is still marked experimental, but it is the same V8 coverage that other tools use.

Coverage tells you which lines ran, not whether your assertions would notice a bug. Task 04.3 checks both: it also injects bugs into the code and expects your tests to fail. That technique is called **mutation testing**.

📖 [Test runner](https://nodejs.org/docs/latest/api/test.html#test-runner), [Running tests from the command line](https://nodejs.org/docs/latest/api/test.html#running-tests-from-the-command-line), [Mocking](https://nodejs.org/docs/latest/api/test.html#mocking), [Test reporters](https://nodejs.org/docs/latest/api/test.html#test-reporters), [Collecting code coverage](https://nodejs.org/docs/latest/api/test.html#collecting-code-coverage), [`--test-coverage-lines`](https://nodejs.org/docs/latest/api/cli.html#--test-coverage-linesthreshold)

## 7. Artifacts

An **artifact** is a file or folder a job uploads to the run: test reports, coverage, build output. It can be downloaded from the run page or by later jobs (and, as in 03.3, by other workflows). Upload reports even when tests fail, which is exactly when you need them:

```yaml
- if: ${{ !cancelled() }}
  uses: actions/upload-artifact@v7
  with:
    name: junit
    path: junit.xml
    retention-days: 7
```

📖 [Workflow artifacts](https://docs.github.com/en/actions/concepts/workflows-and-actions/workflow-artifacts#about-workflow-artifacts), [Storing and sharing data](https://docs.github.com/en/actions/tutorials/store-and-share-data#uploading-build-and-test-artifacts), [actions/upload-artifact](https://github.com/actions/upload-artifact)

## 8. Service containers

Integration tests often need a database or a cache. `services:` starts Docker containers next to the job and stops them when it ends (Linux runners only):

```yaml
jobs:
  integration:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    services:
      postgres:
        image: postgres:17
        env:
          POSTGRES_PASSWORD: postgres
        ports: ['5432:5432']           # job runs on the runner, so map the port to localhost
        options: >-
          --health-cmd pg_isready
          --health-interval 5s
          --health-timeout 5s
          --health-retries 10
    env:
      DATABASE_URL: postgres://postgres:postgres@localhost:5432/postgres
    steps:
      - uses: actions/checkout@v7
      - run: npm ci && npm run test:integration
```

The health check matters: without it, steps start while the database is still booting. A job that itself runs in a `container:` reaches the service by its name (`postgres:5432`) instead of `localhost`.

📖 [Use containerized services](https://docs.github.com/en/actions/tutorials/use-containerized-services), [PostgreSQL service containers](https://docs.github.com/en/actions/tutorials/use-containerized-services/create-postgresql-service-containers), [`jobs.<job_id>.services`](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idservices)

## 9. CI hygiene: new rules

| Rule | What it requires |
| --- | --- |
| `npm-ci` | No `npm install` / `npm i` in scripts (global installs with `-g` are allowed). |
| `setup-node-version` | Every `actions/setup-node` step sets `node-version` or `node-version-file`. |

---

## Tasks

The [`playground/`](playground/) is a small npm project with one real dependency (`semver`), a version helper in `src/bump.mjs` and some files with TODO comments. In the tasks, `playground/` means `modules/04-node-in-ci/playground/`.

Submit each task as a PR into `results` titled `[04.N] ...`, as in [module 01](../01-workflow-basics/README.md#how-to-submit-a-task). Several tasks of this module can go in one PR (`[04.1, 04.2] ...`), or the whole module (`[04] ...`); see [How points are credited](../../README.md#how-points-are-credited). In each job, use only the actions that the task names, plus `actions/setup-node` where the job runs `node` or `npm`: the hygiene rule `no-extra-actions` ([module 01, section 9](../01-workflow-basics/README.md#9-ci-hygiene-enforced-from-this-module-on)) checks it.

### 04.1 ⭐ setup-node, .nvmrc and the npm cache (10 points)

1. Create `playground/.nvmrc` with Node.js 24 or newer.
2. Create `.github/workflows/m04-node.yml`:
   - `pull_request` and `push` for `results`, only when files under `modules/04-node-in-ci/playground/**` or the workflow file itself (`.github/workflows/m04-node.yml`) change;
   - a job `build` with these steps:
     - checkout;
     - `actions/setup-node@v7` that reads the Node.js version from `playground/.nvmrc` (`node-version-file`, [section 1](#1-choosing-the-nodejs-version)) and caches npm (`cache: npm`), keyed on **the playground's** `package-lock.json` (`cache-dependency-path`, not one in the repository root; [section 3](#3-caching-dependencies));
     - `npm ci`, then `npm test`, both run in the playground folder through `working-directory`: on the `npm ci` step, or once for the job in `defaults.run.working-directory` ([section 4](#4-working-directories)). The check reads that key, so a `cd` inside the script does not count.

**Try it (optional, course-check does not check this):** push a second commit to the same PR and compare the setup-node step of the two runs: the second one should report a cache hit.

<details>
<summary>Hint 1: paths in `with:`</summary>

`working-directory` affects only `run` steps. Inputs of `uses` steps, such as `node-version-file`, are paths from the repository root.
</details>

### 04.2 ⭐⭐ A CI script: exit codes and annotations (20 points)

Write `playground/scripts/check-todos.mjs`, a dependency-free ESM script:

- imports only Node.js built-ins, written with the `node:` prefix (`node:fs`, not `fs`; [section 5](#5-nodejs-scripts-for-ci));
- usage, from the playground folder: `node scripts/check-todos.mjs [dir]`. `dir` is optional (default `src`) and relative to the current folder. The script scans `.js`, `.mjs` and `.ts` files in it and all its subfolders, skipping `node_modules`;
- a line with `TODO` → a **warning** annotation ([module 01, section 8](../01-workflow-basics/README.md#8-reading-logs-and-debugging)): `::warning file=<path>,line=<n>::<message>`. A `TODO` directly followed by an issue reference in parentheses, such as `TODO(#12)`, is fine and is not reported;
- a line with `FIXME` → an **error** annotation in the same format;
- `<path>` is relative to the current directory, with forward slashes, for example `src/deep/b.ts`;
- writes `count=<number of findings>` to `$GITHUB_OUTPUT` and a Markdown table to `$GITHUB_STEP_SUMMARY` ([section 5](#5-nodejs-scripts-for-ci) shows both from Node.js);
- exit code `0` with only warnings, `1` with at least one FIXME, `2` if the directory does not exist (with a message on stderr).

Then create `.github/workflows/m04-todos.yml`, on `pull_request` and `push` for `results`, with a `paths:` filter like 04.1's: the playground (`modules/04-node-in-ci/playground/**`) and this workflow's own file (`.github/workflows/m04-todos.yml`). After a checkout, it runs the script on the playground's `src` in a step with an `id`, and prints the count in a **later** step that reads the step output (`steps.<id>.outputs.count`) through `env` ([module 02, section 3](../02-contexts-and-expressions/README.md#between-steps-github_output-and-github_env)).

The grader runs your script against its own small test projects, so the format matters. **Try it (optional):** open the PR's **Files changed** tab afterwards: the warnings appear next to the lines in `src/`.

<details>
<summary>Hint 1: walking a directory</summary>

`readdirSync(dir, { withFileTypes: true })` tells you which entries are directories. Recursion is a few lines. (`fs.readdirSync` also has a `recursive` option; then you filter out `node_modules` paths yourself.)
</details>

<details>
<summary>Hint 2: "not followed by an issue reference"</summary>

A regular expression negative lookahead: `/\bTODO\b(?!\(#\d+\))/`.
</details>

<details>
<summary>Hint 3: Windows paths</summary>

`path.join` uses `\` on Windows. Annotations want `/`. Convert with `p.split(path.sep).join('/')`, or build paths with `path.posix`.
</details>

<details>
<summary>Hint 4: run it locally</summary>

The workflow commands are just text, so run the script in a terminal and read the output. To test outputs, set the variables yourself: `GITHUB_OUTPUT=/tmp/out node scripts/check-todos.mjs; cat /tmp/out`.
</details>

### 04.3 ⭐⭐ node:test with a coverage gate (20 points)

1. Write tests for [`playground/src/bump.mjs`](playground/src/bump.mjs) in `playground/test/*.test.mjs`, using only `node:test` and `node:assert/strict`. Do not change `src/bump.mjs`.
2. Create `.github/workflows/m04-test.yml`, on `pull_request` and `push` for `results`, with a `paths:` filter on the playground and this workflow's own file (`.github/workflows/m04-test.yml`), and with a job `test` that checks out the code, installs the playground's dependencies and runs its tests with:
   - coverage collected (`--experimental-test-coverage`) and the run failing below **90% lines** (`--test-coverage-lines=90`; [section 6](#6-nodetest));
   - a `spec` reporter to the log and a `junit` reporter to a file (`--test-reporter` with `--test-reporter-destination`, section 6);
   - the JUnit file uploaded with `actions/upload-artifact@v7` ([section 7](#7-artifacts)) even when tests fail (`if: ${{ !cancelled() }}`, [module 02](../02-contexts-and-expressions/README.md#status-check-functions)).

Your workflow gates on lines only. The grader is stricter: it runs your tests itself and requires 90% line **and** 80% branch coverage of `src/bump.mjs`. Then it runs them **seven more times against versions of `bump.mjs` with a bug injected**. Each time, at least one of your tests must fail. Read the comments in `bump.mjs` carefully: they describe behaviour your tests should pin down.

<details>
<summary>Hint 1: what to test</summary>

Every branch of `bump` (major, minor, patch with and without prerelease, unknown type), `parseVersion` with valid and invalid input, and `compare` in every direction, including prereleases and equal versions.
</details>

<details>
<summary>Hint 2: testing errors</summary>

`assert.throws(fn, RangeError)` checks the error type, and `assert.throws(fn, /message/)` the message.
</details>

<details>
<summary>Hint 3: coverage is below 90% although bump.mjs is fully tested</summary>

Node.js measures every file your tests load. Importing from `../src/index.mjs` also loads `src/engines.mjs`, which you do not test. Import from `../src/bump.mjs`, or limit the measurement with `--test-coverage-include=src/bump.mjs` (the grader does the latter).
</details>

---

## Practice questions

1. Why should CI use `npm ci` rather than `npm install`?
   <details><summary>Answer</summary>`npm ci` installs exactly what the lockfile says and fails if `package.json` and the lockfile disagree, so CI tests what was committed. `npm install` may resolve different versions and rewrite the lockfile.</details>

2. What does `setup-node` with `cache: npm` cache: `node_modules` or something else? What is the cache key based on?
   <details><summary>Answer</summary>npm's download cache (`~/.npm`), not `node_modules`. The key includes a hash of the lockfile (`cache-dependency-path`), so dependency changes create a new cache.</details>

3. A PR run creates a cache. Can the next push to `main` restore it?
   <details><summary>Answer</summary>No. PR caches are scoped to the PR's merge ref. `main` can only restore caches from `main` itself.</details>

4. What is cache poisoning, and what does GitHub do about it for `pull_request_target` runs?
   <details><summary>Answer</summary>An attacker gets malicious content into a cache that a privileged workflow later restores and executes. Low-trust triggers like `pull_request_target`, `issue_comment` and `workflow_run` can read but not write default-branch caches.</details>

5. Your script found problems. Why prefer `process.exitCode = 1` over `process.exit(1)`?
   <details><summary>Answer</summary>`process.exit()` stops immediately and can cut off pending output, such as buffered stdout or async writes. Setting `exitCode` lets the script finish normally and then exit with that code.</details>

6. What is the conventional difference between exit codes 1 and 2 for a check script?
   <details><summary>Answer</summary>1: the check ran and found a problem. 2: the script was used wrongly (bad arguments, missing input), so the result says nothing about the code.</details>

7. How do you make a workflow fail when line coverage is below 90% with only Node.js?
   <details><summary>Answer</summary>`node --test --experimental-test-coverage --test-coverage-lines=90`. Below the threshold, the process exits with code 1.</details>

8. 100% line coverage, yet a bug slipped through. How is that possible?
   <details><summary>Answer</summary>Coverage shows that lines ran, not that assertions checked their results. A test can execute every line and assert nothing useful. Mutation-style checks (as in 04.3) measure whether tests notice changes.</details>

### Quiz (optional, up to 8 bonus points)

The practice questions above earn no points. For points, take the module quiz: 8 questions from a bank of 12, different from the ones above, each with one or more correct answers.

```bash
npm run quiz -- 04
```

Run it in your copy with `gh` logged in, on whatever branch you are on (uncommitted changes are fine). You do **not** create a branch or switch to one: at the end the command shows your score with explanations and asks "Open a PR with these answers? (Y/n)" (Enter = yes). Then it creates its own branch `quiz/04-<time>` from `origin/results` in a temporary folder, writes `progress/quiz/04.json`, pushes it and opens the PR `[04.quiz] Quiz` into `results`, and prints the PR link. Your folder and branches stay as they are. Merge the PR once course-check is green. Retake it as often as you like; the best attempt counts. `npm run quiz -- 04 --practice` tries it without submitting, and `npm run quiz -- 04 --submit` sends your last saved answers: after you answered **n** to "Open a PR with these answers?" (nothing is sent or scored until then), or if the push or the PR failed. Taking the quiz again replaces the saved answers. Details: [Points and levels](../../README.md#points-and-levels).
