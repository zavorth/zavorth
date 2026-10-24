import fs from 'node:fs';
import path from 'node:path';


describe('browser authentication token storage', () => {
  const repositoryRoot = path.resolve(__dirname, '..', '..');
  const runtimeShellSeg2 = fs.readFileSync(
    path.join(
      repositoryRoot,
      'src/domain/surface/presentation/web-console/web-console-runtime-shell-script/part1-seg2.ts',
    ),
    'utf8',
  );

  it('reads control bearer tokens from sessionStorage first, migrating any localStorage legacy', () => {
    // Source reads from sessionStorage first, then falls back to a legacy
    // localStorage token — and migrates it into sessionStorage, removing it
    // from localStorage (strictly stronger than the old fallback-only rule).
    expect(runtimeShellSeg2).toContain('window.sessionStorage.getItem(AUTH_STORAGE_KEY)');
    expect(runtimeShellSeg2).toContain('window.localStorage.getItem(AUTH_STORAGE_KEY)');
    expect(runtimeShellSeg2).toContain('window.sessionStorage.setItem(AUTH_STORAGE_KEY, legacyToken)');
    expect(runtimeShellSeg2).toContain('window.localStorage.removeItem(AUTH_STORAGE_KEY)');
  });

  it('writes control bearer tokens only to tab-scoped sessionStorage', () => {
    expect(runtimeShellSeg2).toContain('window.sessionStorage.setItem(AUTH_STORAGE_KEY, value)');
    expect(runtimeShellSeg2).toContain('window.localStorage.removeItem(AUTH_STORAGE_KEY)');
  });

  it('stores mobile supervision tokens via the mobile service session mechanism', () => {
    const repositoryRoot = path.resolve(__dirname, '..', '..');
    const mobileSource = fs.readFileSync(
      path.join(
        repositoryRoot,
        'src/domain/surface/presentation/web-app/web-app-supervision-route/mobileSupervisionRoutes.ts',
      ),
      'utf8',
    );

    expect(mobileSource).toContain('ZavorthMobileSupervisionService');
    expect(mobileSource).toContain('validateSessionToken');
    expect(mobileSource).toContain('generateSessionToken');
  });
});

describe('CLI remote documentation egress', () => {
  it('exists as a CLI collection namespace module', () => {
    const repositoryRoot = path.resolve(__dirname, '..', '..');
    const source = fs.readFileSync(
      path.join(repositoryRoot, 'src/presentation/cli//ZavorthCliCollectionNamespace.ts'),
      'utf8',
    );

    expect(source).toContain('runCollection');
    expect(source).toContain('runDocs');
  });
});
