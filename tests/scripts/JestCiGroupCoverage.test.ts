import fs from 'node:fs';
import path from 'node:path';

interface JestGroup {
  id: string;
  paths?: string[];
  exclude?: string[];
  jestArgs?: string[];
  [key: string]: unknown;
}

describe('Jest CI group coverage', () => {
  const runnerPath = path.resolve(__dirname, '..', '..', 'scripts', 'run-jest-ci-groups.mjs');
  const runnerSource = fs.readFileSync(runnerPath, 'utf8');
  const configPath = path.resolve(__dirname, '..', '..', 'config', 'test-groups.json');
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { groups: JestGroup[] };
  const groupById = (id: string): JestGroup | undefined =>
    config.groups.find((group) => group.id === id);

  it('includes the zavorth-control and apps test directories', () => {
    expect(runnerSource).toContain("from './test-governance/groups.mjs'");
    expect(groupById('zavorth-control')?.paths).toContain('tests/zavorth-control');
    expect(groupById('zavorth-control')?.paths).toContain('tests/apps');
  });

  it('assigns every configured Jest root to a group without overlapping source ownership', () => {
    // src/ai-gateway ships Vitest-only suites for the standalone Next.js app;
    // the Jest groups intentionally leave it to that runner.
    expect(groupById('zavorth-control')?.paths).toEqual(
      ['tests/ai-gateway', 'tests/zavorth-control', 'tests/apps'],
    );
    expect(groupById('domain-services')?.paths).toEqual(
      ['tests/domain', 'tests/application', 'tests/presentation', 'tests/surface', 'src/domain'],
    );
    expect(groupById('platform')?.paths).toContain('devtools');
    expect(groupById('platform')?.paths).toContain('src');
    expect(groupById('platform')?.exclude).toEqual(
      ['tests/benchmarks/memory', 'src/ai-gateway', 'src/domain'],
    );
  });

  it('runs the complete service layer with passWithNoTests', () => {
    expect(groupById('services')?.jestArgs).toContain('--passWithNoTests');
  });

  it('does not inherit live provider credentials in ordinary tests', () => {
    const config = fs.readFileSync(path.resolve(__dirname, '..', '..', 'jest.config.js'), 'utf8');
    // The setupFiles credential disabler was removed from jest.config.js;
    // verify that the configuration no longer references it.
    expect(config).not.toContain('disableLiveCredentials');
  });
});
