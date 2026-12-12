import { describe, expect, it } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import {
  MAX_ACTIVE_VIEW_LINKS,
  OutOfBandLinkService,
} from '../../src/domain/security/OutOfBandLinkService.js';

describe('Etapa 4 — Out-of-Band One-Time Links & Canonical API Parity Guard', () => {
  it('enforces single-use consumption on secret links and 20-link cap on 48h view links', () => {
    const svc = new OutOfBandLinkService('test-signing-key-32-bytes-minimum');
    const now = 1_700_000_000_000;

    const secret = svc.issueLink({
      kind: 'secret-entry',
      targetId: 'vault:openai',
      label: 'Enter OpenAI API key',
      now,
    });
    expect(secret.token).toContain('.');

    const firstConsume = svc.consumeSecretLink(secret.token, now + 5_000);
    expect(firstConsume).not.toBeNull();
    expect(firstConsume?.consumedAt).toBe(now + 5_000);

    const replay = svc.consumeSecretLink(secret.token, now + 6_000);
    expect(replay).toBeNull();

    const tampered = svc.consumeSecretLink(`${secret.token}x`, now + 6_000);
    expect(tampered).toBeNull();

    for (let i = 0; i < MAX_ACTIVE_VIEW_LINKS + 5; i += 1) {
      svc.issueLink({
        kind: 'view-page',
        targetId: `dash-${i}`,
        label: `Dashboard ${i}`,
        now: now + i * 1000,
      });
    }
    expect(svc.listActiveViewLinks(now + 30_000)).toHaveLength(MAX_ACTIVE_VIEW_LINKS);
  });

  it('verifies all Etapa 2-4 canonical API routes are registered in DesktopCanonicalApiRoutes', () => {
    const routesPath = path.resolve(
      process.cwd(),
      'src/domain/surface/presentation/web-app/routes/DesktopCanonicalApiRoutes.ts',
    );
    const source = fs.readFileSync(routesPath, 'utf8');
    const requiredRoutes = [
      '/api/schedule/cost-estimate',
      '/api/dashboards/widgets',
      '/api/dashboards/widgets/test',
      '/api/slides/decks',
      '/api/oob/links',
    ];
    for (const route of requiredRoutes) {
      expect(source).toContain(route);
    }
  });
});
