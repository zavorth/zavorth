import {
  capabilityPatternCoversPattern,
  evaluateDelegationLineage,
  findLineageAmplification,
  isAttenuatedCapabilitySubset,
} from '../../../../src/domain/governance/posture/DelegationLineagePolicy.js';
import type { ApprovalPostureAgentLineage } from '../../../../src/domain/governance/posture/ApprovalPostureContract.js';

describe('DelegationLineagePolicy (pure domain policy)', () => {
  describe('capabilityPatternCoversPattern', () => {
    it('covers everything with the full wildcard', () => {
      expect(capabilityPatternCoversPattern('*', 'shell.exec')).toBe(true);
      expect(capabilityPatternCoversPattern('*', 'shell.*')).toBe(true);
    });

    it('covers namespace and prefix wildcards by language containment', () => {
      expect(capabilityPatternCoversPattern('shell.*', 'shell.exec')).toBe(true);
      expect(capabilityPatternCoversPattern('shell.*', 'shell.exec.*')).toBe(true);
      expect(capabilityPatternCoversPattern('she*', 'shell.exec')).toBe(true);
      expect(capabilityPatternCoversPattern('she*', 'shell.*')).toBe(true);
    });

    it('never lets a concrete pattern cover a wildcard', () => {
      expect(capabilityPatternCoversPattern('shell.exec', 'shell.*')).toBe(false);
      expect(capabilityPatternCoversPattern('shell.exec', 'shell.exec')).toBe(true);
    });

    it('rejects widening wildcard coverage', () => {
      expect(capabilityPatternCoversPattern('shell.ex*', 'shell.*')).toBe(false);
      expect(capabilityPatternCoversPattern('shell.*', 'sh*')).toBe(false);
    });
  });

  describe('isAttenuatedCapabilitySubset', () => {
    it('accepts children that restrict or keep the parent subset', () => {
      expect(isAttenuatedCapabilitySubset(['shell.*', 'read_file'], ['shell.read', 'read_file'])).toBe(true);
      expect(isAttenuatedCapabilitySubset(['*'], ['anything.at.all'])).toBe(true);
    });

    it('treats an empty child set as the most attenuated grant', () => {
      expect(isAttenuatedCapabilitySubset(['read_file'], [])).toBe(true);
    });

    it('rejects amplified children', () => {
      expect(isAttenuatedCapabilitySubset(['read_file'], ['read_file', 'shell.exec'])).toBe(false);
    });
  });

  describe('findLineageAmplification', () => {
    it('returns null for a monotonic chain', () => {
      const lineage: ApprovalPostureAgentLineage = [
        { agentId: 'main', attenuatedCapabilities: ['*'] },
        { agentId: 'sub:a', attenuatedCapabilities: ['read.*'] },
        { agentId: 'sub:b', attenuatedCapabilities: ['read.report'] },
      ];
      expect(findLineageAmplification(lineage)).toBeNull();
    });

    it('locates the first amplifying link', () => {
      const lineage: ApprovalPostureAgentLineage = [
        { agentId: 'main', attenuatedCapabilities: ['read.*'] },
        { agentId: 'sub:a', attenuatedCapabilities: ['read.report'] },
        { agentId: 'sub:b', attenuatedCapabilities: ['read.report', 'shell.exec'] },
      ];
      const amplification = findLineageAmplification(lineage);
      expect(amplification).not.toBeNull();
      expect(amplification?.index).toBe(2);
      expect(amplification?.childAgentId).toBe('sub:b');
      expect(amplification?.parentAgentId).toBe('sub:a');
    });
  });

  describe('evaluateDelegationLineage', () => {
    it('allows capabilities inside the attenuated leaf subset', () => {
      const evaluation = evaluateDelegationLineage({
        lineage: [
          { agentId: 'main', attenuatedCapabilities: ['*'] },
          { agentId: 'persona:scout', attenuatedCapabilities: ['read_file', 'web_search'] },
        ],
        capability: 'web_search',
      });
      expect(evaluation.withinScope).toBe(true);
      expect(evaluation.attenuated).toBe(true);
      expect(evaluation.card).toBeNull();
    });

    it('emits a delegation card for capabilities outside the leaf subset', () => {
      const evaluation = evaluateDelegationLineage({
        lineage: [
          { agentId: 'main', attenuatedCapabilities: ['*'] },
          { agentId: 'persona:scout', attenuatedCapabilities: ['read_file'] },
        ],
        capability: 'edit_file',
      });
      expect(evaluation.withinScope).toBe(false);
      expect(evaluation.card).toEqual({
        childAgentId: 'persona:scout',
        parentAgentId: 'main',
        requestedCapability: 'edit_file',
        reason: 'attenuation_exceeded',
      });
    });

    it('fail-closed: an amplified chain rejects every capability, even in-subset ones', () => {
      const evaluation = evaluateDelegationLineage({
        lineage: [
          { agentId: 'main', attenuatedCapabilities: ['read_file'] },
          { agentId: 'sub:coder', attenuatedCapabilities: ['read_file', 'shell.exec'] },
        ],
        capability: 'read_file',
      });
      expect(evaluation.attenuated).toBe(false);
      expect(evaluation.withinScope).toBe(false);
      expect(evaluation.card?.reason).toBe('lineage_amplified');
    });

    it('honors capability aliases when matching the leaf subset', () => {
      const evaluation = evaluateDelegationLineage({
        lineage: [
          { agentId: 'main', attenuatedCapabilities: ['*'] },
          { agentId: 'persona:scout', attenuatedCapabilities: ['workspace.*'] },
        ],
        capability: 'workspace.diff',
        capabilityAliases: ['ws.diff'],
      });
      expect(evaluation.withinScope).toBe(true);
    });
  });
});
