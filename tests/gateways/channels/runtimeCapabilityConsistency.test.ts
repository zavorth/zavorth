import {
  BUILTIN_SURFACE_DESCRIPTORS,
  telegramDescriptor,
  instagramDescriptor,
} from '../../../src/gateways/channels/registerBuiltinChannels.js';
import { listBootableChannelDescriptors } from '../../../src/gateways/channels/channelGatewayBoot.js';
import { EXTERNALLY_MANAGED_CHANNEL_KEYS } from '../../../src/gateways/channels/managedShutdown.js';
import { buildCapabilityManifests } from '../../../src/services/capability-lifecycle/CapabilityLifecycleManifests.js';
import type { CapabilityManifest } from '../../../src/services/CapabilityLifecycleService.js';

const WIRING_KEYS = ['telegram', 'discord', 'whatsapp', 'instagram', 'slack', 'signal', 'imessage', 'teams', 'email'];

function channelManifests(manifests: CapabilityManifest[]): CapabilityManifest[] {
  return manifests.filter((manifest) => WIRING_KEYS.includes(manifest.id));
}

describe('runtime capability consistency gate', () => {
  const manifests = buildCapabilityManifests();
  const publicDescriptors = BUILTIN_SURFACE_DESCRIPTORS.filter((descriptor) => descriptor.isPublicSurface);
  const manifestIds = new Set(manifests.map((manifest) => manifest.id));

  it('grants every public channel descriptor a capability manifest (no forgotten channels)', () => {
    for (const descriptor of publicDescriptors) {
      expect(manifestIds.has(descriptor.id)).toBe(true);
    }
  });

  it('includes the previously forgotten telegram and instagram manifests', () => {
    expect(manifestIds.has(telegramDescriptor.id)).toBe(true);
    expect(manifestIds.has(instagramDescriptor.id)).toBe(true);
  });

  it('keeps every channel manifest tied to a real public descriptor (no ghost channels)', () => {
    const publicIds = new Set(publicDescriptors.map((descriptor) => descriptor.id));
    for (const manifest of channelManifests(manifests)) {
      expect(publicIds.has(manifest.id)).toBe(true);
    }
  });

  it('keeps the bootable set inside the bootstrap wiring keys', () => {
    const wiringSet = new Set(WIRING_KEYS);
    for (const descriptor of listBootableChannelDescriptors()) {
      expect(wiringSet.has(descriptor.id)).toBe(true);
    }
  });

  it('derives external management from descriptors only (single source)', () => {
    const declared = BUILTIN_SURFACE_DESCRIPTORS
      .filter((descriptor) => descriptor.boot?.externallyManaged)
      .map((descriptor) => descriptor.id)
      .sort();
    expect(Array.from(EXTERNALLY_MANAGED_CHANNEL_KEYS).sort()).toEqual(declared);
  });

  it('keeps externally managed channels out of the loop-bootable set but inside the wiring', () => {
    const bootableIds = new Set(listBootableChannelDescriptors().map((descriptor) => descriptor.id));
    const wiringSet = new Set(WIRING_KEYS);
    for (const key of EXTERNALLY_MANAGED_CHANNEL_KEYS) {
      expect(bootableIds.has(key)).toBe(false);
      expect(wiringSet.has(key)).toBe(true);
      expect(manifestIds.has(key)).toBe(true);
    }
  });

  it('treats every builtin channel as loop-bootable: no channel owns a private boot path', () => {
    expect(Array.from(EXTERNALLY_MANAGED_CHANNEL_KEYS)).toEqual([]);
    expect(listBootableChannelDescriptors().map((descriptor) => descriptor.id).sort()).toEqual([...WIRING_KEYS].sort());
  });

  it('boots the telegram control surface on every runtime profile', () => {
    const telegramManifest = manifests.find((manifest) => manifest.id === telegramDescriptor.id);
    expect(telegramManifest?.enabledByDefaultProfiles).toEqual(['core', 'ops', 'full']);
  });

  it('declares channel feature flags on descriptors instead of parallel service tables', () => {
    const editingCapable = BUILTIN_SURFACE_DESCRIPTORS
      .filter((descriptor) => descriptor.supportsMessageEditing === true)
      .map((descriptor) => descriptor.id)
      .sort();
    const draftCapable = BUILTIN_SURFACE_DESCRIPTORS
      .filter((descriptor) => descriptor.supportsDrafts === true)
      .map((descriptor) => descriptor.id)
      .sort();
    expect(editingCapable).toEqual(['discord', 'slack', 'teams', 'telegram'].sort());
    expect(draftCapable).toEqual(['discord', 'slack', 'telegram'].sort());
  });
});
