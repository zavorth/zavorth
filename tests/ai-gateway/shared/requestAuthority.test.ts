import { SignJWT } from 'jose';

import {
  MANAGEMENT_OPERATOR_PRINCIPAL_ID,
  crossOriginMutationDenial,
  isStateChangingMethod,
  resolveDeclaredActorId,
  resolveMutationAuthority,
  resolveRequestPrincipal,
  type RequestPrincipal,
} from '../../../src/ai-gateway/shared/utils/requestAuthority';

const JWT_SECRET = 'phase4-request-authority-secret';

function signedCookie(value: string): string {
  return `auth_token=${value}`;
}

async function validSessionToken(overrides: Record<string, unknown> = {}): Promise<string> {
  return new SignJWT({ authenticated: true, ...overrides })
    .setProtectedHeader({ alg: 'HS256' })
    .setExpirationTime('30m')
    .sign(new TextEncoder().encode(JWT_SECRET));
}

function request(input: {
  method?: string;
  url?: string;
  headers?: Record<string, string>;
  body?: string;
}): Request {
  return new Request(input.url || 'http://127.0.0.1:3000/api/experience/ask', {
    method: input.method || 'POST',
    headers: input.headers || {},
    body: input.body,
  });
}

const cookiePrincipal: RequestPrincipal = {
  principalId: MANAGEMENT_OPERATOR_PRINCIPAL_ID,
  kind: 'session-cookie',
  presentation: 'cookie',
};

const bearerPrincipal: RequestPrincipal = {
  principalId: 'api-key:key-1',
  kind: 'api-key',
  presentation: 'bearer',
};

describe('request authority', () => {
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

  describe('identity resolution', () => {
    it('resolves the signed management session to the operator principal', async () => {
      const token = await validSessionToken();
      const resolved = await resolveRequestPrincipal(
        request({ headers: { cookie: signedCookie(token) } }),
      );

      expect(resolved.ok).toBe(true);
      if (!resolved.ok) return;
      expect(resolved.principal).toEqual(cookiePrincipal);
    });

    it('resolves a stored API key to its own principal', async () => {
      const resolved = await resolveRequestPrincipal(
        request({ headers: { authorization: 'Bearer zk-live-123' } }),
        {
          validateApiKey: async () => true,
          apiKeyPrincipalId: async () => 'api-key:key-1',
        },
      );

      expect(resolved.ok).toBe(true);
      if (!resolved.ok) return;
      expect(resolved.principal).toEqual(bearerPrincipal);
    });

    it('denies an API key the store does not recognise', async () => {
      const resolved = await resolveRequestPrincipal(
        request({ headers: { authorization: 'Bearer zk-revoked' } }),
        { validateApiKey: async () => false },
      );

      expect(resolved).toEqual({
        ok: false,
        denial: {
          status: 403,
          type: 'forbidden',
          message: 'The presented API key is not valid.',
        },
      });
    });

    it('denies an API key that authenticates but cannot be attributed to a principal', async () => {
      const resolved = await resolveRequestPrincipal(
        request({ headers: { authorization: 'Bearer zk-unnamed' } }),
        {
          validateApiKey: async () => true,
          apiKeyPrincipalId: async () => null,
        },
      );

      expect(resolved.ok).toBe(false);
      if (resolved.ok) return;
      expect(resolved.denial.status).toBe(403);
      expect(resolved.denial.type).toBe('forbidden');
    });

    it('never derives a principal id from the secret itself', async () => {
      // Legacy keys are `sk-{random8}`: the last eight characters are the
      // entire secret. Current keys are `sk-{machineId}-{keyId}-{crc8}`, where
      // the trailing CRC is a PBKDF2 output over the machine id and the key id
      // — enough to recover a working key by searching 24 bits. So no part of
      // the credential may appear in the result, in any form.
      const secret = 'sk-DEADBEEF';
      const resolved = await resolveRequestPrincipal(
        request({ headers: { authorization: `Bearer ${secret}` } }),
        {
          validateApiKey: async () => true,
          apiKeyPrincipalId: async () => null,
        },
      );

      const rendered = JSON.stringify(resolved);
      expect(rendered).not.toContain('DEADBEEF');
      expect(rendered).not.toContain('DEADBEE');
      expect(rendered).not.toContain(secret);
    });

    it('denies a request with no credential rather than declining privilege', async () => {
      const resolved = await resolveRequestPrincipal(request({}));

      expect(resolved.ok).toBe(false);
      if (resolved.ok) return;
      expect(resolved.denial.status).toBe(401);
    });

    describe('local operator authority', () => {
      const localPrincipal: RequestPrincipal = {
        principalId: MANAGEMENT_OPERATOR_PRINCIPAL_ID,
        kind: 'local-operator',
        presentation: 'local',
      };

      it('denies a credential-less request when the composition did not opt in', async () => {
        // The default is fail-closed: this module never grants the local
        // operator on its own, so a boundary that forgot to inject the
        // deployment's posture locks the surface rather than opening it.
        const resolved = await resolveRequestPrincipal(request({}));

        expect(resolved.ok).toBe(false);
        if (resolved.ok) return;
        expect(resolved.denial.status).toBe(401);
      });

      it('resolves the operator when the deployment declares auth unnecessary', async () => {
        const resolved = await resolveRequestPrincipal(request({}), {
          localOperatorAuthority: async () => true,
        });

        expect(resolved.ok).toBe(true);
        if (!resolved.ok) return;
        expect(resolved.principal).toEqual(localPrincipal);
      });

      it('denies when the opted-in composition says auth is still required', async () => {
        const resolved = await resolveRequestPrincipal(request({}), {
          localOperatorAuthority: async () => false,
        });

        expect(resolved.ok).toBe(false);
        if (resolved.ok) return;
        expect(resolved.denial.status).toBe(401);
      });

      it('never upgrades a credential that failed to verify into the local operator', async () => {
        // The dangerous ordering: an invalid API key must stay a 403 even when
        // the deployment would have admitted a credential-less caller. Otherwise
        // presenting garbage would be a strictly better strategy than presenting
        // nothing, and a revoked key would keep working.
        const resolved = await resolveRequestPrincipal(
          request({ headers: { authorization: 'Bearer zk-revoked' } }),
          {
            validateApiKey: async () => false,
            localOperatorAuthority: async () => true,
          },
        );

        expect(resolved).toEqual({
          ok: false,
          denial: {
            status: 403,
            type: 'forbidden',
            message: 'The presented API key is not valid.',
          },
        });
      });

      it('never upgrades an unverifiable session token into the local operator', async () => {
        const tampered = `${await validSessionToken()}tampered`;
        const resolved = await resolveRequestPrincipal(
          request({ headers: { cookie: signedCookie(tampered) } }),
          { localOperatorAuthority: async () => true },
        );

        expect(resolved.ok).toBe(false);
        if (resolved.ok) return;
        expect(resolved.denial.status).toBe(401);
      });

      it('gates a local-operator state change on a declared same-origin request', async () => {
        // The local operator has no ambient credential for an attacker to ride,
        // but the request still arrives from a browser, so the origin proof is
        // required exactly as it is for a cookie session.
        const resolved = await resolveMutationAuthority(request({ method: 'POST' }), {
          localOperatorAuthority: async () => true,
        });

        expect(resolved.ok).toBe(false);
        if (resolved.ok) return;
        expect(resolved.denial.status).toBe(403);
        expect(resolved.denial.type).toBe('forbidden');
      });

      it('allows a local-operator state change that declares its own origin', async () => {
        // `new Request(url)` does not synthesise a Host header from the URL in
        // this runtime (verified: `headers.get('host')` is `null`), unlike a real
        // HTTP request where the Host line is always on the wire. The gate
        // compares `Origin` against the host the server observed, so the header
        // has to be supplied here or there is nothing to compare against.
        const resolved = await resolveMutationAuthority(
          request({
            method: 'POST',
            headers: { origin: 'http://127.0.0.1:3000', host: '127.0.0.1:3000' },
          }),
          { localOperatorAuthority: async () => true },
        );

        expect(resolved.ok).toBe(true);
        if (!resolved.ok) return;
        expect(resolved.principal.kind).toBe('local-operator');
      });

      it('denies a local-operator state change whose origin names a foreign host', async () => {
        const resolved = await resolveMutationAuthority(
          request({
            method: 'POST',
            headers: { origin: 'http://evil.example', host: '127.0.0.1:3000' },
          }),
          { localOperatorAuthority: async () => true },
        );

        expect(resolved.ok).toBe(false);
        if (resolved.ok) return;
        expect(resolved.denial.status).toBe(403);
      });

      it('does not gate a local-operator read on origin', async () => {
        const resolved = await resolveMutationAuthority(
          request({ method: 'GET' }),
          { localOperatorAuthority: async () => true },
        );

        expect(resolved.ok).toBe(true);
        if (!resolved.ok) return;
        expect(resolved.principal.kind).toBe('local-operator');
      });
    });

    it('denies a session token the server cannot verify', async () => {
      const tampered = `${await validSessionToken()}tampered`;
      const resolved = await resolveRequestPrincipal(
        request({ headers: { cookie: signedCookie(tampered) } }),
      );

      expect(resolved.ok).toBe(false);
    });

    it('denies a session token that is not marked authenticated', async () => {
      const token = await new SignJWT({ authenticated: false })
        .setProtectedHeader({ alg: 'HS256' })
        .setExpirationTime('30m')
        .sign(new TextEncoder().encode(JWT_SECRET));
      const resolved = await resolveRequestPrincipal(
        request({ headers: { cookie: signedCookie(token) } }),
      );

      expect(resolved.ok).toBe(false);
    });
  });

  describe('state-changing origin policy', () => {
    it('accepts a same-origin cookie mutation', () => {
      expect(
        crossOriginMutationDenial(
          request({
            headers: {
              cookie: signedCookie('irrelevant'),
              host: '127.0.0.1:3000',
              origin: 'http://127.0.0.1:3000',
            },
          }),
          cookiePrincipal,
        ),
      ).toBeNull();
    });

    it('accepts a proxied mutation when Origin matches the forwarded host', () => {
      expect(
        crossOriginMutationDenial(
          request({
            headers: {
              host: '127.0.0.1:3000',
              'x-forwarded-host': 'zavorth.example',
              'x-forwarded-proto': 'https',
              origin: 'https://zavorth.example',
            },
          }),
          cookiePrincipal,
        ),
      ).toBeNull();
    });

    it('rejects a cross-site cookie mutation', () => {
      const denial = crossOriginMutationDenial(
        request({
          headers: {
            cookie: signedCookie('irrelevant'),
            host: '127.0.0.1:3000',
            origin: 'https://attacker.example',
          },
        }),
        cookiePrincipal,
      );

      expect(denial).toEqual({
        status: 403,
        type: 'forbidden',
        message: 'Request origin does not match this deployment.',
      });
    });

    it('rejects a cookie mutation that declares no origin', () => {
      const denial = crossOriginMutationDenial(
        request({
          headers: {
            cookie: signedCookie('irrelevant'),
            host: '127.0.0.1:3000',
          },
        }),
        cookiePrincipal,
      );

      expect(denial?.status).toBe(403);
    });

    it('does not gate a bearer mutation, which a browser cannot be made to send', () => {
      expect(
        crossOriginMutationDenial(
          request({ headers: { authorization: 'Bearer zk-live-123', host: '127.0.0.1:3000' } }),
          bearerPrincipal,
        ),
      ).toBeNull();
    });

    it('does not gate reads', () => {
      expect(isStateChangingMethod('GET')).toBe(false);
      expect(
        crossOriginMutationDenial(
          request({ method: 'GET', headers: { host: '127.0.0.1:3000' } }),
          cookiePrincipal,
        ),
      ).toBeNull();
    });

    it('classifies writes as state changing', () => {
      for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
        expect(isStateChangingMethod(method)).toBe(true);
      }
    });
  });

  describe('declared actor claims', () => {
    it('honours a body that names the authenticated principal', () => {
      expect(resolveDeclaredActorId({ requestedBy: MANAGEMENT_OPERATOR_PRINCIPAL_ID }, cookiePrincipal))
        .toBe(MANAGEMENT_OPERATOR_PRINCIPAL_ID);
    });

    it('refuses a body that names another actor', () => {
      expect(resolveDeclaredActorId({ requestedBy: 'someone-else' }, cookiePrincipal)).toBeNull();
      expect(resolveDeclaredActorId({ userId: 'someone-else' }, cookiePrincipal)).toBeNull();
      expect(resolveDeclaredActorId({ approvedBy: 'someone-else' }, cookiePrincipal)).toBeNull();
      expect(resolveDeclaredActorId({ actorId: 'someone-else' }, bearerPrincipal)).toBeNull();
      expect(resolveDeclaredActorId({ owner: 'someone-else' }, cookiePrincipal)).toBeNull();
    });

    it('uses the principal when no actor is declared', () => {
      expect(resolveDeclaredActorId({}, cookiePrincipal)).toBe(MANAGEMENT_OPERATOR_PRINCIPAL_ID);
      expect(resolveDeclaredActorId(null, cookiePrincipal)).toBe(MANAGEMENT_OPERATOR_PRINCIPAL_ID);
    });
  });

  describe('combined mutation gate', () => {
    it('rejects an unauthenticated mutation before reading its body', async () => {
      const authority = await resolveMutationAuthority(
        request({ body: JSON.stringify({ prompt: 'whoami' }) }),
      );

      expect(authority.ok).toBe(false);
      if (authority.ok) return;
      expect(authority.denial.status).toBe(401);
    });

    it('rejects a cross-site mutation even with a valid session', async () => {
      const token = await validSessionToken();
      const authority = await resolveMutationAuthority(
        request({
          headers: {
            cookie: signedCookie(token),
            host: '127.0.0.1:3000',
            origin: 'https://attacker.example',
          },
        }),
      );

      expect(authority.ok).toBe(false);
      if (authority.ok) return;
      expect(authority.denial).toEqual({
        status: 403,
        type: 'forbidden',
        message: 'Request origin does not match this deployment.',
      });
    });
  });
});