import { describe, expect, it } from '@jest/globals';
import type { ActorIdentity } from '../../../src/domain/governance/domain/actors/ActorIdentity.js';
import type { CapabilityBundle } from '../../../src/domain/governance/domain/actors/CapabilityBundle.js';
import { ActorMenuRenderer } from '../../../src/presentation/actors/ActorMenuRenderer.js';
import { OwnerActorAdminRenderer } from '../../../src/presentation/actors/OwnerActorAdminRenderer.js';
import { renderSurfaceResponseForTarget } from '../../../src/domain/surface/application/surface-response/SurfaceResponseRenderers.js';

describe('ActorMenuRenderer & OwnerActorAdminRenderer', () => {
  const sampleGuest: ActorIdentity = {
    actorId: 'act_guest_42',
    surface: 'telegram',
    platformActorRef: '12345678',
    displayName: 'Guest Alice',
    kind: 'guest',
    role: 'member',
    permissions: [],
    status: 'active',
    createdAt: '2026-09-12T00:00:00.000Z',
    updatedAt: '2026-09-12T00:00:00.000Z',
  };

  const sampleOwner: ActorIdentity = {
    actorId: 'act_owner_1',
    surface: 'whatsapp',
    platformActorRef: '5511999999999',
    displayName: 'Owner Boss',
    kind: 'user',
    role: 'owner',
    permissions: ['execute_tool', 'manage_system', 'manage_actors', 'manage_surfaces'],
    status: 'active',
    createdAt: '2026-09-12T00:00:00.000Z',
    updatedAt: '2026-09-12T00:00:00.000Z',
  };

  const sampleBundle: CapabilityBundle = {
    bundleId: 'bundle_developer',
    label: 'Developer Access',
    capabilities: [
      { tool: 'read_code', grant: 'allow' },
      { tool: 'write_code', grant: 'allow' },
      { tool: 'deploy_production', grant: 'ask-owner' },
      { tool: 'delete_database', grant: 'deny' },
    ],
    spendCeilingPerDayUsd: 10.0,
    requireApprovalAboveRisk: 'high',
  };

  describe('ActorMenuRenderer', () => {
    it('renders structured SurfaceResponse for guest derived from CapabilityBundle', () => {
      const response = ActorMenuRenderer.renderActorMenu(sampleGuest, sampleBundle);

      expect(response.title).toBe('Casa Menu: Developer Access');
      expect(response.summary).toContain('Guest Alice');
      expect(response.summary).toContain('guest');

      // Check blocks
      const listBlock = response.blocks.find((b) => b.kind === 'list');
      expect(listBlock).toBeDefined();
      if (listBlock && listBlock.kind === 'list') {
        expect(listBlock.items).toContain('[Allowed] read_code');
        expect(listBlock.items).toContain('[Requires Approval] deploy_production');
        expect(listBlock.items).toContain('[Denied] delete_database');
      }

      // Check actions
      expect(response.actions).toBeDefined();
      const actionCommands = response.actions?.map((a) => a.command);
      expect(actionCommands).toContain('/menu');
      expect(actionCommands).toContain('/redeem');
    });

    it('renders master owner menu with admin actions', () => {
      const response = ActorMenuRenderer.renderActorMenu(sampleOwner, sampleBundle);

      expect(response.title).toBe('Casa Owner Dashboard');
      const actionCommands = response.actions?.map((a) => a.command);
      expect(actionCommands).toContain('/actors');
      expect(actionCommands).toContain('/coupons');
    });

    it('renders cross-platform payloads across Telegram, Discord, and WhatsApp', () => {
      const response = ActorMenuRenderer.renderActorMenu(sampleGuest, sampleBundle);

      const tgRendered = renderSurfaceResponseForTarget('telegram', response);
      expect(tgRendered.target).toBe('telegram');
      expect(tgRendered.text).toContain('Casa Menu: Developer Access');
      expect(tgRendered.native).toBeDefined();

      const dcRendered = renderSurfaceResponseForTarget('discord', response);
      expect(dcRendered.target).toBe('discord');
      expect(dcRendered.format).toBe('discord-markdown');

      const waRendered = renderSurfaceResponseForTarget('whatsapp', response);
      expect(waRendered.target).toBe('whatsapp');
      expect(waRendered.text).toContain('Casa Menu: Developer Access');
      expect(waRendered.text).toContain('Refresh Menu');
      expect(waRendered.text).toContain('Redeem Code');
    });
  });

  describe('OwnerActorAdminRenderer', () => {
    it('renders resident directory table', () => {
      const response = OwnerActorAdminRenderer.renderActorList([sampleOwner, sampleGuest]);

      expect(response.title).toBe('Casa Residents Directory');
      const tableBlock = response.blocks.find((b) => b.kind === 'table');
      expect(tableBlock).toBeDefined();
      if (tableBlock && tableBlock.kind === 'table') {
        expect(tableBlock.table.rows).toHaveLength(2);
      }
    });

    it('renders coupon list and coupon fiche', () => {
      const coupon = {
        codeHash: 'abc1234567890deadbeef',
        label: 'Summer Access',
        bundleId: 'bundle_developer',
        usesCount: 1,
        maxUses: 10,
        status: 'active' as const,
        redemptions: [
          {
            actorId: 'act_guest_42',
            surface: 'telegram',
            redeemedAt: '2026-09-12T12:00:00.000Z',
          },
        ],
        createdAt: '2026-09-01T00:00:00.000Z',
        updatedAt: '2026-09-01T00:00:00.000Z',
      };

      const listResponse = OwnerActorAdminRenderer.renderCouponList([coupon]);
      expect(listResponse.title).toBe('Coupon Management');

      const ficheResponse = OwnerActorAdminRenderer.renderCouponFiche(coupon);
      expect(ficheResponse.title).toBe('Coupon Fiche: Summer Access');
      expect(ficheResponse.tone).toBe('success');
    });

    it('renders blocklist directory', () => {
      const response = OwnerActorAdminRenderer.renderBlocklist([
        {
          platformActorRef: 'bad_actor_99',
          surface: 'telegram',
          reason: 'Excessive spam',
          blockedAt: '2026-09-01T00:00:00.000Z',
        },
      ]);

      expect(response.title).toBe('House Blocklist');
      expect(response.tone).toBe('warning');
    });
  });
});
