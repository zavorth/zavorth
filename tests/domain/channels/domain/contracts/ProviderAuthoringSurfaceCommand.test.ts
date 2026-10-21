/**
 * Contract of the provider authoring command in the shared surface command
 * catalog: the command must be reachable from the channels, and it must stay
 * operator-only in the Discord slash manifest because it drafts an artifact
 * that runs as code.
 */

import { describe, expect, it } from '@jest/globals';
import {
  getDiscordSlashCommandManifest,
  getSharedSurfaceCommandContract,
} from '../../../../../src/domain/channels/domain/contracts/SharedSurfaceCommandContract.js';

describe('provider authoring in the shared surface command contract', () => {
  it('declares the command for the shared surfaces', () => {
    const entry = getSharedSurfaceCommandContract().find((candidate) => candidate.commandType === '/provider-author');
    expect(entry).toBeDefined();
    expect(entry?.discordSlashName).toBe('provider-author');
    expect(entry?.description).toBeTruthy();
  });

  it('is exposed in the Discord manifest to operators but not to public users', () => {
    const operatorManifest = getDiscordSlashCommandManifest({
      commandExposure: 'full',
      publicServerMode: false,
    });
    const publicManifest = getDiscordSlashCommandManifest({
      commandExposure: 'full',
      publicServerMode: true,
    });

    expect(operatorManifest.some((entry) => entry.discordSlashName === 'provider-author')).toBe(true);
    expect(publicManifest.some((entry) => entry.discordSlashName === 'provider-author')).toBe(false);
  });
});
