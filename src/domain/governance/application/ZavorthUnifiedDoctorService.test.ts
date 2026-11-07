/**
 * The doctor of the voice — the governance read-model of the dictation.
 *
 * The doctor reads the truth from the owner of each capability. These tests
 * prove the two things an operator depends on: the state the doctor shows
 * is the state that exists, and the remedy it points at is a path the
 * operator can actually take.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it } from '@jest/globals';

import { VoiceDictationReadinessService } from '../../../domain/channels/infrastructure/adapters/voice/VoiceDictationReadinessService.js';
import type { VoiceConsentService } from '../../../domain/channels/voice/VoiceConsentService.js';
import { ZavorthUnifiedDoctorService } from './ZavorthUnifiedDoctorService.js';

const temporaryRoots: string[] = [];

const makeProjectRoot = (): string => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-doctor-'));
  temporaryRoots.push(root);
  return root;
};

afterEach(() => {
  while (temporaryRoots.length > 0) {
    const root = temporaryRoots.pop();
    if (root) {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
});

const readinessWith = (
  projectRoot: string,
  states: Record<string, 'pending' | 'accepted' | 'revoked'>,
): VoiceDictationReadinessService => {
  const consent = {
    getStatus: (_userId: string, scope: string) => ({
      id: `id-${scope}`,
      userId: 'cli-operator',
      status: states[scope] ?? 'pending',
      acceptedAt: states[scope] === 'accepted' ? '2026-11-07T00:00:00.000Z' : null,
      revokedAt: states[scope] === 'revoked' ? '2026-11-07T00:00:00.000Z' : null,
      scope,
      version: '1.0',
    }),
  } as Pick<VoiceConsentService, 'getStatus'>;

  return new VoiceDictationReadinessService({
    projectRoot,
    operator: 'cli-operator',
    consent,
  });
};

const voiceItems = async (
  projectRoot: string,
  states: Record<string, 'pending' | 'accepted' | 'revoked'>,
): Promise<Map<string, { status: string; message: string; remediation?: string }>> => {
  const doctor = new ZavorthUnifiedDoctorService({
    projectRoot,
    readiness: readinessWith(projectRoot, states),
  });
  const report = await doctor.runAudit();
  const voice = report.categories.find((category) => category.category === 'voice');
  const items = new Map<string, { status: string; message: string; remediation?: string }>();
  for (const check of voice?.checks ?? []) {
    items.set(check.id, {
      status: check.status,
      message: check.message,
      ...(check.remediation ? { remediation: check.remediation } : {}),
    });
  }
  return items;
};

describe('ZavorthUnifiedDoctorService - voice consent', () => {
  it('shows every capability the dictation has, with the state that exists', async () => {
    const projectRoot = makeProjectRoot();

    const items = await voiceItems(projectRoot, {
      'voice-capture-local': 'accepted',
      'voice-paste-external': 'pending',
      'voice-mute-other-apps': 'revoked',
    });

    expect(items.get('voice-consent:voice-capture-local')?.status).toBe('ok');
    expect(items.get('voice-consent:voice-paste-external')?.status).toBe('warning');
    expect(items.get('voice-consent:voice-mute-other-apps')?.status).toBe('warning');
    expect(items.get('voice-consent:voice-mute-other-apps')?.message).toContain('revoked');
  });

  it('points a pending capability at a path the operator can take', async () => {
    const projectRoot = makeProjectRoot();

    const items = await voiceItems(projectRoot, { 'voice-paste-external': 'pending' });

    const remediation = items.get('voice-consent:voice-paste-external')?.remediation;
    expect(remediation).toContain('voice-paste-external');
    // The remedy must name a surface that exists. The committed tree has no
    // "zavorth voice consent accept" command, so a remedy that names one
    // sends the operator to a door that is not there.
    expect(remediation).not.toContain('zavorth voice consent accept');
  });

  it('says nothing about a remedy when the capability is already granted', async () => {
    const projectRoot = makeProjectRoot();

    const items = await voiceItems(projectRoot, { 'voice-capture-local': 'accepted' });

    expect(items.get('voice-consent:voice-capture-local')?.remediation).toBeUndefined();
  });
});
