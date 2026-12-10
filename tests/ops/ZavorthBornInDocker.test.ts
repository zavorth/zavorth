import fs from 'node:fs';
import path from 'node:path';

/**
 * P8/S6 structural gate: the born-in-Docker artifacts must stay HONEST —
 * every promise the image recipe makes has to match a verifiable fact of
 * the runtime it claims to boot. This suite runs without Docker: it is the
 * anti-erosion law for the recipe itself.
 */
describe('Zavorth born-in-Docker (P8/S6) — structural honesty gate', () => {
  const root = path.resolve(__dirname, '../..');
  const dockerfile = fs.readFileSync(path.join(root, 'Dockerfile'), 'utf8');
  const dockerignore = fs.readFileSync(path.join(root, '.dockerignore'), 'utf8');
  const compose = fs.readFileSync(path.join(root, 'deploy', 'docker-compose.prod.yml'), 'utf8');
  const sandbox = fs.readFileSync(path.join(root, 'deploy', 'docker-compose.sandbox.yml'), 'utf8');
  const smoke = fs.readFileSync(path.join(root, 'scripts', 'zavorth-docker-smoke.mjs'), 'utf8');
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

  it('the duplicate production Dockerfile is extinct (one canonical recipe)', () => {
    expect(fs.existsSync(path.join(root, 'deploy', 'production.Dockerfile'))).toBe(false);
  });

  it('the container command matches the REAL build output and the production host supervisor exists', () => {
    // tsconfig rootDirs (src + devtools) produce dist/src/host.js — the
    // supervisor that forks the runtime worker (dist/src/index.js).
    expect(/CMD\s+\["node",\s*"dist\/src\/host\.js"\]/.test(dockerfile)).toBe(true);
    expect(fs.existsSync(path.join(root, 'src', 'host.ts'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'src', 'index.ts'))).toBe(true);
    // The worker the supervisor forks is the package main.
    expect(pkg.main).toBe('dist/src/index.js');
  });

  it('the build stage copies EXACTLY what npm run build consumes', () => {
    for (const required of [
      'COPY package.json package-lock.json ./',
      'COPY tsconfig.json tsconfig.base.json tsconfig.core.json tsconfig.ops.json ./',
      'COPY src ./src',
      'COPY devtools ./devtools',
      'scripts/check-surface-syntax.mjs',
      'scripts/setup-v3.ts',
      'scripts/ops-go.ts',
      'scripts/ops-doctor.ts',
    ]) {
      expect(dockerfile).toContain(required);
    }
    // npm ci without the lockfile is a hard failure — the ignore file must
    // not exclude it (the pre-S6 .dockerignore did; that killed every build).
    expect(/^\s*package-lock\.json\s*$/m.test(dockerignore)).toBe(false);
    expect(/^\s*src\s*$/m.test(dockerignore)).toBe(false);
  });

  it('the runtime image carries the fail-closed boot assets (config/)', () => {
    // The channel plugin catalog is read cwd-relative and aborts the boot
    // when absent — an image without config/ would never come up.
    expect(dockerfile).toContain('COPY --from=build --chown=zavorth:zavorth /usr/src/app/config ./config');
    expect(fs.existsSync(path.join(root, 'config', 'channel-plugin-catalog.json'))).toBe(true);
  });

  it('hardened runtime shape: non-root dedicated user, dumb-init, read-only-friendly volumes', () => {
    expect(/USER\s+zavorth/.test(dockerfile)).toBe(true);
    expect(/groupadd -g 10001 zavorth/.test(dockerfile)).toBe(true);
    expect(/ENTRYPOINT \["dumb-init", "--"\]/.test(dockerfile)).toBe(true);
    expect(/VOLUME \["\/usr\/src\/app\/data",\s*"\/usr\/src\/app\/tmp",\s*"\/usr\/src\/app\/memory"\]/.test(dockerfile)).toBe(true);
  });

  it('the healthcheck targets the REAL route the runtime serves (/healthz)', () => {
    expect(dockerfile).toContain("fetch('http://127.0.0.1:33333/healthz'");
    expect(compose).toContain('/healthz');
    // ...and the route is served by the zavorth-control legacy route service.
    const legacyRoutes = fs.readFileSync(
      path.join(root, 'src', 'domain', 'gateway', 'application', 'ZavorthControlLegacyRouteService.ts'),
      'utf8',
    );
    expect(legacyRoutes).toContain("pathname === '/healthz'");
    // The ai-gateway-only Next.js route is NOT a promise this runtime makes.
    expect(dockerfile).not.toContain('/api/auth/status');
  });

  it('compose: canonical recipe, persistent governance state, no host socket by default', () => {
    expect(compose).toContain('dockerfile: Dockerfile');
    // Approval-harness snapshots + receipts live under .zavorth — the
    // read-only rootfs needs the state volume or journaling silently fails.
    expect(compose).toContain('zavorth_state:/usr/src/app/.zavorth');
    expect(compose).toContain('read_only: true');
    expect(compose).toContain('no-new-privileges:true');
    // The host Docker socket NEVER rides the default compose.
    expect(compose).not.toContain('docker.sock');
  });

  it('sibling sandbox boxes are OPT-IN: socket only in the override, non-root preserved', () => {
    expect(sandbox).toContain('/var/run/docker.sock:/var/run/docker.sock');
    expect(sandbox).toContain('group_add:');
    // The override keeps the non-root user (only the socket group is added).
    expect(sandbox).not.toContain('user: root');
    // And the default compose is the one the override layers on.
    expect(sandbox).toContain('docker-compose.prod.yml');
  });

  it('the born-in-Docker smoke proves the full loop with the real artifacts', () => {
    expect(smoke).toContain('docker-compose.prod.yml');
    expect(smoke).toContain('/healthz');
    // The smoke NEVER layers the sandbox override (no host socket in tests).
    expect(smoke).not.toContain('docker-compose.sandbox.yml');
    expect(smoke).toContain("healthPayload.service !== 'zavorth-control'");
    expect(smoke).toContain('process.exit(2)');
  });

  it('the host supervisor persists self-heal backups under the data volume root', () => {
    const host = fs.readFileSync(path.join(root, 'src', 'host.ts'), 'utf8');
    // Pre-S6 bug: __dirname-relative resolution put compiled-run backups in
    // dist/data (unwritable under a read-only rootfs, invisible to /data).
    expect(host).toContain("path.resolve(config.projectRoot || process.cwd(), 'data')");
    expect(host).not.toContain("path.resolve(__dirname, '..', 'data'");
  });
});
