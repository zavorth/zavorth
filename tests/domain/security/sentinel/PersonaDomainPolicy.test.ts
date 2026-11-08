import { describe, expect, it } from '@jest/globals';

import {
  personaDomainPolicy,
  isPersonaDomainPermitted,
} from '../../../../src/domain/security/sentinel/PersonaDomainPolicy.js';

const DOMAINS = ['api.nasdaq.com', '*.example.org', 'finance.yahoo.com'];

describe('persona domain policy', () => {
  it('permits an exact declared domain', () => {
    expect(personaDomainPolicy().decide({ personaId: 'p', allowedDomains: DOMAINS }, { host: 'api.nasdaq.com', method: 'GET' }).allowed).toBe(true);
  });

  it('permits a subdomain of a wildcard declaration', () => {
    expect(isPersonaDomainPermitted('cdn.example.org', DOMAINS)).toBe(true);
    expect(isPersonaDomainPermitted('deep.cdn.example.org', DOMAINS)).toBe(true);
  });

  it('permits the wildcard root itself, which the declaration covers', () => {
    expect(isPersonaDomainPermitted('example.org', DOMAINS)).toBe(true);
  });

  it('refuses a host that merely shares a suffix', () => {
    expect(isPersonaDomainPermitted('notnasdaq.com', ['nasdaq.com'])).toBe(false);
    expect(isPersonaDomainPermitted('evil-example.org', ['*.example.org'])).toBe(false);
  });

  it('refuses a host the persona did not declare', () => {
    expect(isPersonaDomainPermitted('evil.example.com', DOMAINS)).toBe(false);
  });

  it('treats an empty declaration as nothing permitted, not as everything', () => {
    expect(isPersonaDomainPermitted('api.nasdaq.com', [])).toBe(false);
    expect(isPersonaDomainPermitted('api.nasdaq.com', null)).toBe(false);
  });

  it('honours the explicit wildcard as an opt-in to everything', () => {
    expect(isPersonaDomainPermitted('anything.example', ['*'])).toBe(true);
  });

  it('is case- and whitespace-insensitive, as a host list must be', () => {
    expect(isPersonaDomainPermitted(' API.Nasdaq.COM ', ['api.nasdaq.com'])).toBe(true);
    expect(isPersonaDomainPermitted('api.nasdaq.com', [' API.Nasdaq.COM '])).toBe(true);
  });

  it('gives one answer for one question, whichever caller asks', () => {
    // The two egress paths used to answer this differently. They no longer can.
    const direct = isPersonaDomainPermitted('cdn.example.org', DOMAINS);
    const throughPolicy = personaDomainPolicy().decide(
      { personaId: 'p', allowedDomains: DOMAINS },
      { host: 'cdn.example.org', method: 'GET' },
    ).allowed;

    expect(direct).toBe(throughPolicy);
    expect(direct).toBe(true);
  });
});
