import fs from 'node:fs';
import path from 'node:path';

/**
 * Operator-surface asset root boundary.
 *
 * The dashboard shell is authored inside this repository at
 * assets/zavorth-control, and two different operators serve it:
 * - WebConsoleAssetService (web-console static routes)
 * - ZavorthControlServiceHelpers.serveZavorthControlAsset (native control routes)
 *
 * Both must resolve that directory from the project that is actually running.
 * A hardcoded machine-specific absolute path serves assets from whichever
 * checkout happens to sit at that path, and a wrong segment silently degrades
 * the route to the review-bench fallback HTML instead of the real shell.
 */

const REPOSITORY_ROOT = path.resolve(__dirname, '..', '..');
const ASSET_DIRECTORY = 'zavorth-control';

const OPERATOR_ASSET_SOURCES = [
  'src/domain/surface/presentation/web-console/WebConsoleAssetService.ts',
  'src/domain/surface/presentation/zavorthControl/zavorthControl-service/ZavorthControlServiceHelpers.ts',
];

/** A string literal opening on a Windows drive root, e.g. 'C:/...' or "C:\\...". */
const DRIVE_ROOT_LITERAL = /['"`][A-Za-z]:[\\/]/;
/** The project-root resolution each operator is required to derive its root from. */
const PROJECT_ROOT_RESOLUTION = /process\.cwd\(\)|config\.projectRoot/;

function readSource(relativePath: string): string {
  return fs.readFileSync(path.join(REPOSITORY_ROOT, relativePath), 'utf8');
}

describe('operator surface asset root boundary', () => {
  it.each(OPERATOR_ASSET_SOURCES)('%s never pins an absolute machine path', (relativePath) => {
    expect(readSource(relativePath)).not.toMatch(DRIVE_ROOT_LITERAL);
  });

  it.each(OPERATOR_ASSET_SOURCES)('%s derives the asset root from the running project', (relativePath) => {
    expect(readSource(relativePath)).toMatch(PROJECT_ROOT_RESOLUTION);
  });

  it.each(OPERATOR_ASSET_SOURCES)('%s names the real asset directory segment', (relativePath) => {
    // Assert the joined segments, not just the segment name: a stray route
    // literal such as '/zavorthControl' must not satisfy this invariant.
    expect(readSource(relativePath)).toContain(`'assets', '${ASSET_DIRECTORY}'`);
  });

  it('ships the operator shell inside this repository', () => {
    // Both operators read assets/zavorth-control/index.html. If the shell is not
    // part of the checkout, the route degrades to the review bench HTML instead.
    expect(fs.existsSync(path.join(REPOSITORY_ROOT, 'assets', ASSET_DIRECTORY, 'index.html'))).toBe(true);
  });
});