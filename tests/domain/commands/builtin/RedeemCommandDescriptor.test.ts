import { createRedeemCommandDescriptor } from '../../../../src/domain/execution/infrastructure/commands/builtin/RedeemCommandDescriptor.js';
import { ActorSqliteStore } from '../../../../src/infrastructure/actors/ActorSqliteStore.js';
import { ActorRegistryService } from '../../../../src/application/actors/ActorRegistryService.js';
import { CouponService } from '../../../../src/application/actors/CouponService.js';
import { ActorAuditService } from '../../../../src/application/actors/ActorAuditService.js';

describe('RedeemCommandDescriptor', () => {
  let store: ActorSqliteStore;
  let registry: ActorRegistryService;
  let couponService: CouponService;
  let auditService: ActorAuditService;
  let actorId: string;

  beforeEach(() => {
    store = new ActorSqliteStore({ dbPath: ':memory:' });
    registry = new ActorRegistryService(store);
    couponService = new CouponService(store, registry);
    auditService = new ActorAuditService(store);

    const actor = registry.resolveOrCreateActor({
      surface: 'cli',
      platformActorRef: 'cli_ref_1',
      displayName: 'Test Actor',
      defaultKind: 'guest',
    });
    actorId = actor.actorId;
  });

  it('should have required command descriptor metadata and slash aliases', () => {
    const descriptor = createRedeemCommandDescriptor({
      couponService,
      actorRegistry: registry,
      actorStore: store,
      actorAudit: auditService,
    });

    expect(descriptor.id).toBe('access.redeem_coupon');
    expect(descriptor.toolName).toBe('redeem_coupon');
    expect(descriptor.slashAliases).toContain('/redeem');
    expect(descriptor.slashAliases).toContain('/claim');
    expect(descriptor.slashAliases).toContain('redeem');
    expect(descriptor.slashAliases).toContain('claim');
    expect(descriptor.requiresApproval).toBe(false);
  });

  it('should fail gracefully when code argument is missing', async () => {
    const descriptor = createRedeemCommandDescriptor({
      couponService,
      actorRegistry: registry,
      actorStore: store,
      actorAudit: auditService,
    });

    const result = await descriptor.execute({});
    expect(result.success).toBe(false);
    expect(result.error).toBe('MISSING_COUPON_CODE');
  });

  it('should return error when coupon code is invalid or unrecognized', async () => {
    const descriptor = createRedeemCommandDescriptor({
      couponService,
      actorRegistry: registry,
      actorStore: store,
      actorAudit: auditService,
    });

    const result = await descriptor.execute(
      { code: 'INVALID_CODE_XYZ' },
      { userId: actorId, channel: 'cli' },
    );

    expect(result.success).toBe(false);
    expect(result.error).toBe('REDEMPTION_REJECTED');
  });

  it('should successfully redeem a valid coupon and return bundle receipt', async () => {
    couponService.createCoupon({
      code: 'WELCOME_CODE_2026',
      label: 'Welcome Test Pack',
      bundleId: 'bundle_guest_public_default',
    });

    const descriptor = createRedeemCommandDescriptor({
      couponService,
      actorRegistry: registry,
      actorStore: store,
      actorAudit: auditService,
    });

    const result = await descriptor.execute(
      { code: 'WELCOME_CODE_2026' },
      { userId: actorId, channel: 'cli' },
    );

    expect(result.success).toBe(true);
    expect(result.message).toContain('Guest Public Default Bundle');
    expect(result.receipts).toBeDefined();
    expect(result.receipts?.[0]).toContain(`coupon_redeemed:${actorId}`);
  });

  it('localizes the missing-code prompt when the execution context carries a locale', async () => {
    const descriptor = createRedeemCommandDescriptor({
      couponService,
      actorRegistry: registry,
      actorStore: store,
      actorAudit: auditService,
    });

    const result = await descriptor.execute({}, { userId: actorId, channel: 'cli', locale: 'pt' });

    expect(result.success).toBe(false);
    expect(result.error).toBe('MISSING_COUPON_CODE');
    expect(result.message).toContain('Informe o código do cupom');
    expect(result.formattedOutput).toContain('Informe o código do cupom');
  });

  it('renders localized success copy and formatted output for pt', async () => {
    couponService.createCoupon({
      code: 'WELCOME_CODE_PT',
      label: 'Welcome Test Pack',
      bundleId: 'bundle_guest_public_default',
    });

    const descriptor = createRedeemCommandDescriptor({
      couponService,
      actorRegistry: registry,
      actorStore: store,
      actorAudit: auditService,
    });

    const result = await descriptor.execute(
      { code: 'WELCOME_CODE_PT' },
      { userId: actorId, channel: 'cli', locale: 'pt' },
    );

    expect(result.success).toBe(true);
    expect(result.message).toContain('resgatado com sucesso');
    expect(result.formattedOutput).toContain('resgatado com sucesso');
  });
});
