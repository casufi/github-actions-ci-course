# The course engine

Everything that grades your work and tracks your progress lives here. You do not need to read it to take the course, but you will in module 06, where this engine is the case study.

| Path | Role |
| --- | --- |
| `course.json` | Registry of modules, tasks, points, levels and the course `version` (what each version changed: [`CHANGELOG.md`](../CHANGELOG.md) in the repository root). Ids are permanent: see [docs/changing-the-course.md](../docs/changing-the-course.md). |
| `quiz/NN.json` | Each module's quiz bank: questions, options, hashed keys of the correct options, explanations. Question ids, options and keys are permanent. |
| `lib/` | Pure helpers: PR title parsing, workflow YAML reading, hygiene rules, integrity rules, progress maths, module resets, quizzes (selection and scoring), registry compatibility, a tiny REST client and git wrapper. |
| `scripts/` | Entry points the course workflows run, one per step, plus `reset.mjs` and `quiz.mjs` behind `npm run reset` and `npm run quiz`. |
| `checks/NN.N.test.mjs` | One `node:test` suite per task. `course-check` runs the suite named in your PR title. |
| `tests/` | Tests for the engine itself (`npm test`). |

The workflows that use it are `.github/workflows/course-check.yml` (grading, read-only token) and `.github/workflows/course-progress.yml` (the bot that rebuilds `PROGRESS.md` after a merge).

Task PRs may not change anything here; the integrity step rejects them.
