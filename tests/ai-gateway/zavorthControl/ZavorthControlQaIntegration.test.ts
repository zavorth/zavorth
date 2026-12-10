import { readFileSync } from 'fs';
import {join, resolve} from 'path';


const rootDir = resolve(__dirname, '../../../');

describe('ZavorthControlQaIntegration', () => {
  const packageJson = JSON.parse(
    readFileSync(join(rootDir, 'package.json'), 'utf8'),
  ) as { scripts: Record<string, string> };

  it('exposes the ZavorthControl visual QA gates through product scripts', () => {
    // The dedicated ZavorthControl QA gates run the visual QA script and keep
    // a parity check for CI.
    expect(packageJson.scripts['zavorth:zavorthControl-visual-qa']).toContain(
      'zavorth-control-visual-qa.ts',
    );
    expect(packageJson.scripts['zavorth:zavorthControl-visual-qa:check']).toContain(
      'zavorth-control-visual-qa-check.mjs',
    );
  });

  it('keeps the zavorthControl suite in dedicated jest CI groups', () => {
    expect(packageJson.scripts['test:ci:ai-gateway']).toContain('--group=zavorth-control');
    expect(packageJson.scripts['test:ci:domain-zavorthControl']).toContain('--group=domain-zavorthControl');
  });

  it('runs the ZavorthControl gate in the local CI core path', () => {
    // The local core gate chains the fast product verification and the
    // architecture checks; the ai-gateway type check stays available as a
    // dedicated script for the CI type-check job.
    expect(packageJson.scripts['gate']).toContain('npm run verify:product-fast');
    expect(packageJson.scripts['gate']).toContain('npm run verify:arch');
    expect(packageJson.scripts['check:ai-gateway']).toContain(
      'tsconfig.check-ai-gateway.json --noEmit',
    );
  });

  it('runs the ZavorthControl gate before the long product QA matrix', () => {
    const productQa = readFileSync(
      join(rootDir, 'scripts/product-final-qa.mjs'),
      'utf8',
    );

    expect(productQa).toContain("runStep('zavorth control cockpit gate', npmCmd, ['run', 'qa:zavorthControl'])");
    const cockpitIndex = productQa.indexOf("['run', 'qa:zavorthControl']");
    const productMatrixIndex = productQa.indexOf('runStep(', cockpitIndex + 1);
    expect(cockpitIndex).toBeGreaterThanOrEqual(0);
    expect(productMatrixIndex).toBeGreaterThan(cockpitIndex);
  });

  it('documents the QA integration as part of the ZavorthControl readiness pack', () => {
    const readiness = readFileSync(
      join(rootDir, 'docs/product-direction.md'),
      'utf8',
    );
    const qaIntegration = readFileSync(
      join(rootDir, 'docs/product-direction.md'),
      'utf8',
    );

    expect(readiness).toContain('Data readiness');
    expect(readiness).toContain('qa:zavorthControl');
    expect(qaIntegration).toContain('qa:zavorthControl');
    expect(qaIntegration).toContain('qa:zavorthControl-real');
    expect(qaIntegration).toContain('qa:ci:core');
    expect(qaIntegration).toContain('qa:product');
  });
});
