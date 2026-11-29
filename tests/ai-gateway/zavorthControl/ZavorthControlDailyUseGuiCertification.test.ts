import fs from 'fs';
import path from 'path';


const root = path.resolve(__dirname, '../../../');

function read(relativePath: string): string {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

describe('ZavorthControl daily-use GUI certification wiring', () => {
  it('exposes the daily-use GUI certification as a projection-only ZavorthControl route', () => {
    const route = [
      read('src/domain/surface/presentation/web-app/WebAppRuntimeStateRouteService.ts'),
      read('src/domain/surface/presentation/web-app/WebAppRuntimeZavorthControlRouteService.ts'),
    ].join('\n');

    expect(route).toContain("'/api/web/zavorthControl/gui-certification-v1'");
    expect(route).toContain('new ZavorthDailyUseGuiCertificationService().certify');
    expect(route).toContain('desktopCanBypassRuntime: false');
    expect(route).toContain('policyBrokerRequiredForMutableActions: true');
    expect(route).toContain('rawSecretsSerialized: false');
  });

  it('keeps the certification documented as a pre-desktop gate', () => {
    const docs = read('docs/protocol/runtime-api-v1.md');

    expect(docs).toContain('/api/web/zavorthControl/gui-certification-v1');
    expect(docs).toContain('Daily-Use GUI Certification');
    expect(docs).toContain('status, health, providers, channels, approvals, receipts, missions, chat, events and governed actions');

    // The certification suites run as part of the jest test matrix (testMatch
    // **/*.test.ts); the retired npm script wiring was removed from package.json.
    expect(fs.existsSync(path.join(root, 'tests/application/services/ZavorthDailyUseGuiCertificationService.test.ts'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'tests/ai-gateway/zavorthControl/ZavorthControlDailyUseGuiCertification.test.ts'))).toBe(true);
  });
});
