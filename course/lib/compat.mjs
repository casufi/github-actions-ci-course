// Backward compatibility of the course registry (docs/changing-the-course.md).
//
// The progress bot rebuilds every learner's PROGRESS.md from scratch with the CURRENT
// course.json. So a course update that renames a task, changes its points or brings a
// retired task back would silently change points people have already earned. These pure
// functions catch that: `validateCourse` checks one registry on its own, and
// `compareCourses` checks a new registry against the one it replaces.
import { activeModules, allTasks } from './course.mjs';
import { compareBanks } from './quiz.mjs';

const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)$/;
const STATUSES = new Set([undefined, 'active', 'retired']);

export function parseVersion(v) {
  const m = SEMVER_RE.exec(v ?? '');
  return m ? m.slice(1).map(Number) : null;
}

export function compareVersions(a, b) {
  const [x, y] = [parseVersion(a), parseVersion(b)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  return 0;
}

// One registry on its own: returns a list of problems (empty when it is fine).
export function validateCourse(course) {
  const errors = [];
  if (!parseVersion(course.version)) errors.push(`"version" must look like 1.2.3, got ${JSON.stringify(course.version)}.`);

  const tasks = allTasks(course);
  const byId = new Map();
  for (const t of tasks) {
    if (byId.has(t.id)) errors.push(`Task id ${t.id} is used twice. Ids are permanent and never reused.`);
    byId.set(t.id, t);
    if (!t.id.startsWith(`${t.module}.`)) errors.push(`Task ${t.id} is in module ${t.module}; its id must start with "${t.module}.".`);
    if (!STATUSES.has(t.status)) errors.push(`Task ${t.id}: unknown status "${t.status}" (use "retired" or leave it out).`);
  }

  const moduleIds = new Set();
  for (const m of course.modules) {
    if (moduleIds.has(m.id)) errors.push(`Module id ${m.id} is used twice.`);
    moduleIds.add(m.id);
    if (!STATUSES.has(m.status)) errors.push(`Module ${m.id}: unknown status "${m.status}".`);
    if (m.replacedBy !== undefined) {
      if (m.status !== 'retired') errors.push(`Module ${m.id} has "replacedBy" but is not retired.`);
      const r = course.modules.find((x) => x.id === m.replacedBy);
      if (!r || r.status === 'retired') errors.push(`Module ${m.id}: "replacedBy" must name an active module, got "${m.replacedBy}".`);
    }
  }
  for (const m of activeModules(course)) {
    const n = m.tasks.filter((t) => t.status !== 'retired').length;
    if (n < 2 || n > 4) errors.push(`Module ${m.id} has ${n} active tasks; a module has 2 to 4.`);
  }

  const replaced = new Map();
  for (const t of tasks.filter((x) => x.replaces !== undefined)) {
    const old = byId.get(t.replaces);
    if (!old) errors.push(`Task ${t.id} replaces unknown task ${t.replaces}.`);
    else if (!old.retired) errors.push(`Task ${t.id} replaces ${t.replaces}, which is not retired. Retire it first.`);
    if (t.replaces === t.id) errors.push(`Task ${t.id} replaces itself.`);
    if (replaced.has(t.replaces)) errors.push(`Tasks ${replaced.get(t.replaces)} and ${t.id} both replace ${t.replaces}.`);
    replaced.set(t.replaces, t.id);
  }

  for (const level of course.levels) {
    const r = level.requires ?? {};
    for (const id of r.modules ?? []) {
      const m = course.modules.find((x) => x.id === id);
      if (!m || m.status === 'retired') errors.push(`Level ${level.id} requires module ${id}, which is unknown or retired.`);
    }
    for (const id of r.tasks ?? []) {
      const t = byId.get(id);
      if (!t || t.retired) errors.push(`Level ${level.id} requires task ${id}, which is unknown or retired. Point it at the replacement.`);
    }
  }
  return errors;
}

// A comparable copy without the free-text comment, so a comment edit needs no new version.
const canonical = (course) => JSON.stringify({ ...course, $comment: undefined });

// What a version bump allows: 'major', 'minor', 'patch', 'none' or 'down'.
export function bumpKind(baseVersion, headVersion) {
  const [a, b] = [parseVersion(baseVersion), parseVersion(headVersion)];
  if (!a || !b) return null;
  for (const [i, kind] of ['major', 'minor', 'patch'].entries()) {
    if (b[i] > a[i]) return kind;
    if (b[i] < a[i]) return 'down';
  }
  return 'none';
}

// Additions and retirements: new tasks, modules or quiz questions, and tasks, modules or
// questions that became retired. Each needs at least a minor version.
function structuralChanges(base, head, baseBanks, headBanks) {
  const changes = [];
  const baseTasks = new Map(allTasks(base).map((t) => [t.id, t]));
  for (const t of allTasks(head)) {
    const old = baseTasks.get(t.id);
    if (!old) changes.push(`task ${t.id} was added`);
    else if (t.retired && !old.retired) changes.push(`task ${t.id} was retired`);
  }
  for (const m of head.modules) {
    const old = base.modules.find((x) => x.id === m.id);
    if (!old) changes.push(`module ${m.id} was added`);
    else if (m.status === 'retired' && old.status !== 'retired') changes.push(`module ${m.id} was retired`);
  }
  for (const [id, bank] of Object.entries(headBanks)) {
    const old = new Map((baseBanks[id]?.questions ?? []).map((q) => [q.id, q]));
    for (const q of bank?.questions ?? []) {
      if (!old.has(q.id)) changes.push(`quiz question ${q.id} was added`);
      else if (q.status === 'retired' && old.get(q.id).status !== 'retired') changes.push(`quiz question ${q.id} was retired`);
    }
  }
  return changes;
}

// `base` is the registry being replaced (main before the PR), `head` the new one;
// baseBanks/headBanks are their quiz banks by module id ({ "03": bank }).
// Returns { errors, breaking, majorBump }. Breaking changes are errors unless the major
// version grew: a new major version is a deliberate, announced break
// (docs/changing-the-course.md).
export function compareCourses(base, head, { baseBanks = {}, headBanks = {} } = {}) {
  const breaking = [];
  const errors = [];
  const headTasks = new Map(allTasks(head).map((t) => [t.id, t]));

  for (const old of allTasks(base)) {
    const now = headTasks.get(old.id);
    if (!now) {
      breaking.push(`Task ${old.id} was removed. Keep it and mark it "status": "retired" instead.`);
      continue;
    }
    if (now.module !== old.module) breaking.push(`Task ${old.id} moved from module ${old.module} to ${now.module}.`);
    if (now.points !== old.points) breaking.push(`Task ${old.id} points changed ${old.points} -> ${now.points}. Retire it and add a new task instead.`);
    if (now.difficulty !== old.difficulty) breaking.push(`Task ${old.id} difficulty changed ${old.difficulty} -> ${now.difficulty}.`);
    if (old.retired && !now.retired) breaking.push(`Task ${old.id} was retired and is active again. A retired task stays retired.`);
    if (old.replaces !== undefined && now.replaces !== old.replaces) breaking.push(`Task ${old.id} "replaces" changed.`);
  }
  for (const old of base.modules) {
    const now = head.modules.find((m) => m.id === old.id);
    if (!now) breaking.push(`Module ${old.id} was removed. Keep it and mark it "status": "retired" instead.`);
    else if (old.status === 'retired' && now.status !== 'retired') breaking.push(`Module ${old.id} was retired and is active again.`);
  }
  if (head.quizMaxScore !== base.quizMaxScore) breaking.push(`quizMaxScore changed ${base.quizMaxScore} -> ${head.quizMaxScore}.`);
  for (const [id, bank] of Object.entries(baseBanks)) breaking.push(...compareBanks(bank, headBanks[id], id));

  const bump = bumpKind(base.version, head.version);
  if (bump === 'down') errors.push(`"version" went down: ${base.version} -> ${head.version}.`);
  if (bump === 'none') {
    const ids = new Set([...Object.keys(baseBanks), ...Object.keys(headBanks)]);
    const changedBanks = [...ids].filter((id) => JSON.stringify(baseBanks[id] ?? null) !== JSON.stringify(headBanks[id] ?? null));
    if (canonical(base) !== canonical(head)) {
      errors.push(`course.json changed but "version" is still ${head.version}. Raise it and add a CHANGELOG entry.`);
    } else if (changedBanks.length) {
      errors.push(`Quiz bank ${changedBanks.join(', ')} changed but "version" is still ${head.version}. Raise it and add a CHANGELOG entry.`);
    }
  }
  if (bump === 'patch') {
    const structural = structuralChanges(base, head, baseBanks, headBanks);
    if (structural.length) {
      errors.push(`A patch version is only for wording and fixes; ${structural.join(', ')}. Raise the minor version instead.`);
    }
  }
  const majorBump = bump === 'major';
  if (!majorBump) errors.push(...breaking);
  return { errors, breaking, majorBump };
}

// CHANGELOG.md (repository root) must have a "## [x.y.z]" heading for the current version.
export function changelogHasVersion(changelog, version) {
  const escaped = version.replace(/\./g, '\\.');
  return new RegExp(`^## \\[${escaped}\\]`, 'm').test(changelog);
}
