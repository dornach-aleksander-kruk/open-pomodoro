/** The oldest supported minor release of each older major, as in `engines` in package.json. */
const OLDEST: Readonly<Record<number, readonly [minor: number, patch: number]>> = {
  22: [22, 2],
  24: [15, 0],
};
const FIRST_CURRENT_MAJOR = 26;

/**
 * What to tell someone whose Node can't run pomo, or undefined if it can. Older
 * versions lack node:sqlite, or the parts of it that Drizzle needs, and would
 * crash with a stack trace. npm only warns about `engines` when installing.
 */
export function unsupportedNodeMessage(version: string): string | undefined {
  const [major = 0, minor = 0, patch = 0] = version.split(".").map((part) => parseInt(part, 10));
  if (major >= FIRST_CURRENT_MAJOR) return undefined;
  const oldest = OLDEST[major];
  if (oldest && (minor > oldest[0] || (minor === oldest[0] && patch >= oldest[1]))) {
    return undefined;
  }
  return `needs Node.js 22.22.2+, 24.15+ or 26+, but this is Node.js ${version}. Get a newer one from https://nodejs.org`;
}
