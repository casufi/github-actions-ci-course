# The course engine

Everything that grades your work and tracks your progress lives here. You do not need to read it to take the course, but you will in module 06, where this engine is the case study.

| Path | Role |
| --- | --- |
| `course.json` | Registry of modules, tasks, points, levels and the course `version`. Ids are permanent: see [docs/changing-the-course.md](../docs/changing-the-course.md). |
| `CHANGELOG.md` | What each course version changed. |
| `lib/` | Pure helpers: PR title parsing, workflow YAML reading, hygiene rules, integrity rules, progress maths, module resets, registry compatibility, a tiny REST client and git wrapper. |
| `scripts/` | Entry points the course workflows run, one per step, plus `reset.mjs` behind `npm run reset`. |
| `checks/NN.N.test.mjs` | One `node:test` suite per task. `course-check` runs the suite named in your PR title. |
| `tests/` | Tests for the engine itself (`npm test`). |

The workflows that use it are `.github/workflows/course-check.yml` (grading, read-only token) and `.github/workflows/course-progress.yml` (the bot that rebuilds `PROGRESS.md` after a merge).

Task PRs may not change anything here; the integrity step rejects them.
