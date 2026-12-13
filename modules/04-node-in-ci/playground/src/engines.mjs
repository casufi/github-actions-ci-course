// Uses a real dependency, so `npm ci` and the npm cache have something to do.
import semver from 'semver';

// TODO(#12): support multiple ranges separated by "||" in the message
export function checkEngine(range, version = process.versions.node) {
  // TODO: explain why we coerce here
  const ok = semver.satisfies(semver.coerce(version), range);
  return ok ? `Node.js ${version} satisfies ${range}` : `Node.js ${version} does not satisfy ${range}`;
}
