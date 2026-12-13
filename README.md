# GitHub Actions CI for JavaScript developers

A hands-on course that takes you from "I have never written a workflow" to building real CI automation on your own: a PR description check, a tested Node.js parser, a bot that commits to `CHANGELOG.md` after each merge, and a release workflow.

It is written for developers who already know git and JavaScript/TypeScript well, so it spends no time on either and all of it on how CI works and how to do it safely.

## How the course works

- **Eight modules** in [`modules/`](modules/). Each has theory with links to the exact section of the official docs, 2 to 4 practical tasks and a self-test.
- **You submit every task as a pull request** into the `results` branch. A workflow called **course-check** grades it: it reads your workflow files, runs tests, and, where it matters, waits for your workflow to actually run and pass.
- **No solutions in the repo.** Hints are hidden in `<details>` blocks. Try first, open a hint when stuck.
- **A bot tracks your progress.** After every merge it rebuilds [`PROGRESS.md`](PROGRESS.md): points, level and what you need for the next level. In module 06 you take that bot apart.
- **CI hygiene grows with you.** Every PR is also checked for good habits (timeouts, least-privilege permissions, locked dependencies...). Each module switches on the rules it teaches, and your older workflows must keep up.

## Branches

| Branch | What it is |
| --- | --- |
| `main` | The course itself, untouched. Course updates land here. Start here if you want to take the course from scratch. |
| `results` | Your work. Default branch. Every task PR targets it, and the bot commits `PROGRESS.md` here. |

To start over, or to let someone else take the course: create a fresh `results` branch from `main`.

## Getting started

1. In **Settings → Actions → General**, make sure Actions are allowed, and under **Workflow permissions** keep the default **Read repository contents** permission. Workflows that need more ask for it themselves; you will see why in module 03.
2. Install the [GitHub CLI](https://cli.github.com/) and log in with `gh auth login`.
3. Clone the repository and switch to `results`.
4. Optional but recommended: install [actionlint](https://github.com/rhysd/actionlint) and use Node.js 26 (see [`.nvmrc`](.nvmrc)).
5. Open [module 01](modules/01-workflow-basics/README.md).

## Modules

| # | Module | Tasks | Points |
| --- | --- | --- | --- |
| 01 | [Workflow basics](modules/01-workflow-basics/README.md) | 3 | 40 |
| 02 | [Contexts, expressions and data flow](modules/02-contexts-and-expressions/README.md) | 3 | 50 |
| 03 | [Permissions and security](modules/03-permissions-and-security/README.md) | 4 | 100 |
| 04 | [Node.js in CI](modules/04-node-in-ci/README.md) | 3 | 50 |
| 05 | [Reading pull request data](modules/05-reading-pr-data/README.md) | 3 | 75 |
| 06 | [Bots that commit](modules/06-committing-bots/README.md) | 4 | 125 |
| 07 | [Organizing CI at scale](modules/07-organizing-ci/README.md) | 3 | 60 |
| 08 | [Capstone: a changelog system](modules/08-capstone-changelog/README.md) | 4 | 125 |

Each self-test is worth up to 8 points: 625 points for tasks plus 64 for self-tests.

## Points and levels

Tasks are worth ⭐ Easy 10, ⭐⭐ Medium 20 or ⭐⭐⭐ Hard 35 points. A self-test gives 1 point per correct answer.

| Level | Requirements | What it shows |
| --- | --- | --- |
| Beginner | You started. | |
| Junior | Modules 01–02 done, 80+ points, each of their self-tests 5/8+ | You write workflows for the right events, control when jobs run and pass data between jobs. |
| Middle | Modules 01–05 done, 280+ points, tasks 03.2, 03.3 and 05.3, self-tests 5/8+ | You set token permissions on purpose, spot injection and pwn-request risks, and write tested Node.js scripts that read PR data. |
| Strong Middle | All modules done, 560+ points, every Hard task, self-tests 6/8+ | You build PR checks, tested parsers, loop-safe commit bots and release automation on your own. |

## License

Copyright © 2026 casufi. All rights reserved. You may use this course for your own personal learning; see [LICENSE](LICENSE) for what is and is not allowed.
