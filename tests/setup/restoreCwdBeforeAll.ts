import path from 'node:path';

// Suites share Jest workers; a suite that changes cwd without restoring it
// would leak that directory into every later suite on the same worker, where
// cwd-relative resolves (skill paths, manifest scans) silently break.
// Anchor restoration to the repository root (two levels up from tests/setup)
// before each suite file so cross-suite state stays deterministic, without
// disturbing cwd a suite sets up for its own tests.
const repoRoot = path.resolve(__dirname, '..', '..');

beforeAll(() => {
  if (process.cwd() !== repoRoot) {
    process.chdir(repoRoot);
  }
});
