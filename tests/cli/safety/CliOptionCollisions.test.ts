import { describe, it, expect } from '@jest/globals';
import { LazyCommandRegistry } from '../../../src/presentation/cli/descriptor/LazyCommandRegistry.js';

describe('CLI Safety: Option and Flag Collision Gate', () => {
  const registry = new LazyCommandRegistry();
  const descriptors = registry.listDescriptors();

  it('contains zero duplicate flag names within any individual command descriptor', () => {
    for (const desc of descriptors) {
      if (!desc.flags || desc.flags.length === 0) continue;

      const seenNames = new Set<string>();
      for (const flag of desc.flags) {
        const normalizedName = flag.name.toLowerCase();
        expect(seenNames.has(normalizedName)).toBe(false);
        seenNames.add(normalizedName);
      }
    }
  });

  it('contains zero colliding flag aliases within any individual command descriptor', () => {
    for (const desc of descriptors) {
      if (!desc.flags || desc.flags.length === 0) continue;

      const seenIdentifiers = new Set<string>();
      for (const flag of desc.flags) {
        seenIdentifiers.add(flag.name.toLowerCase());
      }

      for (const flag of desc.flags) {
        if (!flag.aliases) continue;
        for (const alias of flag.aliases) {
          const normalizedAlias = alias.toLowerCase();
          expect(seenIdentifiers.has(normalizedAlias)).toBe(false);
          seenIdentifiers.add(normalizedAlias);
        }
      }
    }
  });

  it('guarantees that primary command aliases resolve deterministically without cross-namespace collision', () => {
    const aliasToCommandMap = new Map<string, string>();

    for (const desc of descriptors) {
      // Primary ID must not be claimed by another command
      const primaryId = desc.id.toLowerCase();
      if (aliasToCommandMap.has(primaryId)) {
        expect(aliasToCommandMap.get(primaryId)).toBe(desc.id);
      } else {
        aliasToCommandMap.set(primaryId, desc.id);
      }

      if (desc.aliases) {
        for (const alias of desc.aliases) {
          const normalizedAlias = alias.toLowerCase();
          if (aliasToCommandMap.has(normalizedAlias)) {
            // If already claimed, must be the exact same canonical command family
            const existing = aliasToCommandMap.get(normalizedAlias);
            expect(existing).toBe(desc.id);
          } else {
            aliasToCommandMap.set(normalizedAlias, desc.id);
          }
        }
      }
    }
  });
});
