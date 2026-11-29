import { SignJWT } from 'jose';

import { readFileSync } from 'fs';
import { resolve } from 'path';

import {
  MANAGEMENT_OPERATOR_PRINCIPAL_ID,
  resolveMutationAuthority,
  resolveRequestPrincipal,
} from '../../../src/ai-gateway/shared/utils/requestAuthority';

const JWT_SECRET = 'phase4-session-renewal-secret';

function readRenewRoute(): string {
  return readFileSync(
    resolve(__dirname, '../../../src/ai-gateway/app/api/auth/renew/route.ts'),
    'utf8',
  );
}

async function validSessionToken(): Promise<string> {
  return new SignJWT({ authenticated: true })
    .setProtectedHeader({ alg: 'HS256' })
    .setExpirationTime('30d')
    .sign(new TextEncoder().encode(JWT_SECRET));
}

async function expiredSessionToken(): Promise<string> {
  return new SignJWT({ authenticated: true })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt(Math.floor(Date.now() / 1000) - 60 * 60 * 24 * 31)
    .setExpirationTime(Math.floor(Date.now() / 1000) - 60 * 60 * 24)
    .sign(new TextEncoder().encode(JWT_SECRET));
}

function renewalRequest(input: {
  method?: string;
  token?: string;
  origin?: string;
  host?: string;
}): Request {
  const headers: Record<string, string> = {};
  if (input.token) {
    headers.cookie = `auth_token=${input.token}`;
  }
  if (input.origin) {
    headers.origin = input.origin;
  }
  if (input.host) {
    headers.host = input.host;
  }
  return new Request('http://127.0.0.1:3000/api/auth/renew', {
    method: input.method || 'POST',
    headers,
  });
}

describe('session renewal boundary', () => {
  const originalSecret = process.env.JWT_SECRET;

  beforeAll(() => {
    process.env.JWT_SECRET = JWT_SECRET;
  });

  afterAll(() => {
    if (originalSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = originalSecret;
    }
  });

  describe('the route is shaped so renewal cannot be used as a login bypass', () => {
    it('verifies the presented session through the boundary rather than minting a cookie', () => {
      const route = readRenewRoute();

      expect(route).toContain('resolveMutationAuthority(request)');
      expect(route).toContain("new SignJWT({ authenticated: true })");
      expect(route).toContain('maxAge: AUTH_SESSION_TTL_SECONDS');
      expect(route).toContain('httpOnly: true');
      expect(route).toContain('sameSite: "lax"');
    });

    it('refuses to renew anything but the browser session cookie', () => {
      const route = readRenewRoute();

      const guardIndex = route.indexOf("authority.principal.kind !== \"session-cookie\"");
      const mintIndex = route.indexOf('new SignJWT');
      expect(guardIndex).toBeGreaterThanOrEqual(0);
      expect(mintIndex).toBeGreaterThan(guardIndex);
    });

    it('keeps the renewal response non-cacheable', () => {
      const route = readRenewRoute();

      expect(route).toContain('AUTH_NO_STORE_HEADERS');
      expect(route).toContain('"Cache-Control": "no-store, max-age=0"');
      expect(route).toContain('"X-Content-Type-Options": "nosniff"');
    });
  });

  describe('a session that is still valid can renew', () => {
    it('resolves the operator principal from the presented cookie', async () => {
      const token = await validSessionToken();
      const resolved = await resolveRequestPrincipal(renewalRequest({ token }));

      expect(resolved.ok).toBe(true);
      if (!resolved.ok) return;
      expect(resolved.principal.principalId).toBe(MANAGEMENT_OPERATOR_PRINCIPAL_ID);
      expect(resolved.principal.kind).toBe('session-cookie');
      expect(resolved.principal.presentation).toBe('cookie');
    });

    it('passes the mutation boundary when the request comes from this deployment', async () => {
      const token = await validSessionToken();
      const resolved = await resolveMutationAuthority(
        renewalRequest({ token, origin: 'http://127.0.0.1:3000', host: '127.0.0.1:3000' }),
      );

      expect(resolved.ok).toBe(true);
    });
  });

  describe('a session that ended cannot renew itself', () => {
    it('denies an expired cookie instead of minting a fresh one', async () => {
      const token = await expiredSessionToken();
      const resolved = await resolveMutationAuthority(renewalRequest({ token }));

      expect(resolved.ok).toBe(false);
      if (resolved.ok) return;
      expect(resolved.denial.status).toBe(401);
      expect(resolved.denial.type).toBe('unauthorized');
    });

    it('denies a tampered cookie', async () => {
      const token = `${await validSessionToken()}tampered`;
      const resolved = await resolveMutationAuthority(renewalRequest({ token }));

      expect(resolved.ok).toBe(false);
      if (resolved.ok) return;
      expect(resolved.denial.status).toBe(401);
    });

    it('denies a request that presents no session at all', async () => {
      const resolved = await resolveMutationAuthority(renewalRequest({}));

      expect(resolved.ok).toBe(false);
      if (resolved.ok) return;
      expect(resolved.denial.status).toBe(401);
    });
  });

  describe('a renewal cannot be triggered cross-site', () => {
    it('denies a cookie-authenticated POST whose origin names another site', async () => {
      const token = await validSessionToken();
      const resolved = await resolveMutationAuthority(
        renewalRequest({
          token,
          origin: 'http://attacker.example',
          host: '127.0.0.1:3000',
        }),
      );

      expect(resolved.ok).toBe(false);
      if (resolved.ok) return;
      expect(resolved.denial.status).toBe(403);
      expect(resolved.denial.type).toBe('forbidden');
    });

    it('denies a cookie-authenticated POST that declares no origin', async () => {
      const token = await validSessionToken();
      const resolved = await resolveMutationAuthority(renewalRequest({ token }));

      expect(resolved.ok).toBe(false);
      if (resolved.ok) return;
      expect(resolved.denial.status).toBe(403);
    });
  });
});