import semver from 'semver';

// The highest stable version in a list, ignoring invalid entries and pre-releases.
export function latestStable(versions) {
  const stable = versions.filter((v) => semver.valid(v) && !semver.prerelease(v));
  return stable.length ? semver.rsort(stable)[0] : null;
}
