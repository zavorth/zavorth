import { describe, expect, it, beforeEach } from '@jest/globals';
import {
  CanonicalWireProtocol,
  type ElectronIpcMainLike,
} from '../../../../../src/domain/surface/presentation/wire/CanonicalWireProtocol.js';
import {
  SparkListRequestSchema,
  SparkListResponseSchema,
  SparkCreateRequestSchema,
  SparkCreateResponseSchema,
  SparkToggleRequestSchema,
  SparkToggleResponseSchema,
  CapabilityExecuteRequestSchema,
  CapabilityExecuteResponseSchema,
  TokenomicsGetRequestSchema,
  TokenomicsGetResponseSchema,
  RadarPingProviderRequestSchema,
  RadarPingProviderResponseSchema,
} from '../../../../../src/domain/surface/presentation/wire/CanonicalWireContracts.js';

describe('Onda 10: Canonical Zod Wire Protocol & Modular Locales', () => {
  describe('CanonicalWireProtocol (Zod Schema IPC Boundary)', () => {
    let wire: CanonicalWireProtocol;

    beforeEach(() => {
      wire = new CanonicalWireProtocol();
    });

    it('registers and executes sparks.list with validated output', async () => {
      wire.register('sparks.list', SparkListRequestSchema, SparkListResponseSchema, async (req) => {
        return {
          sparks: [
            {
              id: 'architect',
              name: 'System Architect',
              role: 'System Architect Engineer',
              swarmEnabled: true,
              isolationMode: 'direct',
              createdAt: '2026-10-24T00:00:00Z',
              updatedAt: '2026-10-24T00:00:00Z',
            },
          ],
        };
      });

      const response = await wire.dispatch('sparks.list', {});
      expect(response.ok).toBe(true);
      expect((response.data as { sparks: Array<{ id: string }> }).sparks[0]?.id).toBe('architect');
    });

    it('rejects malformed requests fail-closed without crashing', async () => {
      wire.register('sparks.create', SparkCreateRequestSchema, SparkCreateResponseSchema, async (req) => {
        return {
          spark: {
            id: req.id || 'created',
            name: req.name,
            role: req.role || 'Autonomous Specialist',
            swarmEnabled: req.swarmEnabled,
            isolationMode: req.isolationMode,
            createdAt: '2026-10-24T00:00:00Z',
            updatedAt: '2026-10-24T00:00:00Z',
          },
        };
      });

      // Sending invalid payload (missing required 'name')
      const invalidResponse = await wire.dispatch('sparks.create', { role: 'Tester' });
      expect(invalidResponse.ok).toBe(false);
      expect(invalidResponse.code).toBe('WIRE_REQUEST_VALIDATION_FAILED');
      expect(invalidResponse.details).toBeDefined();

      // Sending valid payload
      const validResponse = await wire.dispatch('sparks.create', { name: 'QA Spark', role: 'Tester' });
      expect(validResponse.ok).toBe(true);
      expect((validResponse.data as { spark: { name: string } }).spark.name).toBe('QA Spark');
    });

    it('returns error when dispatching to an unregistered channel', async () => {
      const response = await wire.dispatch('unknown.channel', {});
      expect(response.ok).toBe(false);
      expect(response.code).toBe('CHANNEL_NOT_FOUND');
    });

    it('safely catches internal handler exceptions into error envelope', async () => {
      wire.register('sparks.toggle', SparkToggleRequestSchema, SparkToggleResponseSchema, async () => {
        throw new Error('Database locked during toggle');
      });

      const response = await wire.dispatch('sparks.toggle', { id: 'coder' });
      expect(response.ok).toBe(false);
      expect(response.code).toBe('INTERNAL_HANDLER_EXCEPTION');
      expect(response.error).toContain('Database locked during toggle');
    });

    it('validates tokenomics and radar wire contracts', async () => {
      wire.register('tokenomics.get', TokenomicsGetRequestSchema, TokenomicsGetResponseSchema, async (req) => ({
        usedTokens: 14500,
        tokenLimit: 100000,
        costEstimateUsd: 0.0435,
        windowMinutes: req.windowMinutes || 60,
      }));

      wire.register('radar.ping', RadarPingProviderRequestSchema, RadarPingProviderResponseSchema, async (req) => ({
        providerId: req.providerId,
        latencyMs: 85,
        status: 'optimal',
      }));

      const tokenomicsRes = await wire.dispatch('tokenomics.get', { windowMinutes: 30 });
      expect(tokenomicsRes.ok).toBe(true);

      const radarRes = await wire.dispatch('radar.ping', { providerId: 'anthropic' });
      expect(radarRes.ok).toBe(true);
      expect((radarRes.data as { status: string }).status).toBe('optimal');
    });

    it('binds registered handlers to Electron ipcMain interface cleanly', async () => {
      const handlers = new Map<string, (event: unknown, ...args: unknown[]) => Promise<unknown>>();
      const mockIpcMain: ElectronIpcMainLike = {
        handle: (channel, listener) => {
          handlers.set(channel, listener);
        },
        removeHandler: (channel) => {
          handlers.delete(channel);
        },
      };

      wire.register('capabilities.execute', CapabilityExecuteRequestSchema, CapabilityExecuteResponseSchema, async (req) => ({
        capabilityId: req.capabilityId,
        result: 'executed successfully',
        durationMs: 12,
      }));

      wire.bindToIpcMain(mockIpcMain);

      expect(handlers.has('capabilities.execute')).toBe(true);
      const listener = handlers.get('capabilities.execute')!;
      const result = (await listener(null, { capabilityId: 'run_tests' })) as { ok: boolean };
      expect(result.ok).toBe(true);
    });
  });
});
