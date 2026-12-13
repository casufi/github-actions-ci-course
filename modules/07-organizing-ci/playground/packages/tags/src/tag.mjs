import semver from 'semver';

// A release tag for a version: "v1.2.3". Throws on an invalid version.
export function releaseTag(version) {
  const clean = semver.valid(version);
  if (!clean) throw new Error(`not a semantic version: ${version}`);
  return `v${clean}`;
}
