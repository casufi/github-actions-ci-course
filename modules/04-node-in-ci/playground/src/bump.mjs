// A tiny semantic-version helper. Task 04.3: write tests that pin down its behaviour.
const SEMVER = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;

export function parseVersion(version) {
  const m = SEMVER.exec(version);
  if (!m) throw new TypeError(`Invalid version: ${version}`);
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]), pre: m[4] ?? null };
}

// bump('1.2.3', 'minor') === '1.3.0'
// A prerelease "patch" bump releases it: bump('1.2.3-rc.1', 'patch') === '1.2.3'
export function bump(version, type) {
  const v = parseVersion(version);
  switch (type) {
    case 'major':
      return `${v.major + 1}.0.0`;
    case 'minor':
      return `${v.major}.${v.minor + 1}.0`;
    case 'patch':
      return v.pre ? `${v.major}.${v.minor}.${v.patch}` : `${v.major}.${v.minor}.${v.patch + 1}`;
    default:
      throw new RangeError(`Unknown bump type: ${type}`);
  }
}

// Returns -1, 0 or 1. A prerelease sorts before its release: 1.0.0-rc.1 < 1.0.0.
export function compare(a, b) {
  const x = parseVersion(a);
  const y = parseVersion(b);
  for (const key of ['major', 'minor', 'patch']) {
    if (x[key] !== y[key]) return x[key] < y[key] ? -1 : 1;
  }
  if (x.pre === y.pre) return 0;
  if (x.pre === null) return 1;
  if (y.pre === null) return -1;
  return x.pre < y.pre ? -1 : 1;
}
