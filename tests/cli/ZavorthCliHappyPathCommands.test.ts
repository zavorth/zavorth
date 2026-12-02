import { readFileSync } from 'fs';
import {join, resolve} from 'path';


const root = resolve(__dirname, '../../');

describe('Zavorth CLI happy path commands', () => {
  it('routes start/open to ops-go, connect to the connector suite, and keeps learn/tools as read-only live surfaces', () => {
    const cli = readFileSync(join(root, 'src/zavorth-cli.ts'), 'utf8');
    const live = readFileSync(join(root, 'src/presentation/cli//ZavorthCliLiveNamespaces.ts'), 'utf8');
    const liveServices = readFileSync(join(root, 'src/presentation/cli//live/ZavorthCliSatelliteAndServicesNamespace.ts'), 'utf8');
    const launcher = readFileSync(join(root, 'src/presentation/cli//ZavorthCliBuiltinLauncher.ts'), 'utf8');

    // Daily open surface: start/open are live (ops-go), not guide-only.
    expect(cli).toMatch(/if \(command === 'start'\)[\s\S]{0,200}?promoted\('ops-go'/);
    expect(cli).toMatch(/if \(command === 'open' \|\| command === 'control'\)[\s\S]{0,200}?promoted\('ops-go'/);
    expect(cli).toMatch(/unavailableCommand\('(?:start|open)', 'ops-go'\)/);
    expect(launcher).toMatch(/if \(command === 'start' \|\| command === 'quickstart'\)[\s\S]{0,200}?runPromotedScript\('ops-go'/);

    // `connect` is a real connector suite owned by the builtin launcher;
    // learn/tools stay read-only live status (no silent installs/sends).
    expect(launcher).toMatch(/if \(command === 'connect'\)[\s\S]{0,200}?resolveConnectIntent/);
    for (const command of ['learn', 'tools']) {
      expect(live).toContain(`'${command}'`);
      expect(live).toContain(`case '${command}'`);
    }
    expect(live).toContain('runDailySurface');
    expect(liveServices).toContain("sideEffects: 'read-only'");

    const dailySurfaceBlock = liveServices.slice(
      liveServices.indexOf('export async function runDailySurface'),
      liveServices.indexOf('export async function runSatellite'),
    );
    expect(dailySurfaceBlock).not.toMatch(/transaction plane|policy broker|quarantine/i);
  });
});
