import { resolveCanonicalActorUserId, type ActorResolutionContext } from '../../../src/domain/actors/CanonicalActorResolver.js';
import { config } from '../../../src/shared/config/index.js';

describe('CanonicalActorResolver', () => {
  const originalAllowed = config.allowedUserIds;

  afterEach(() => {
    config.allowedUserIds = originalAllowed;
  });

  it('returns explicit user id when passed directly as string', () => {
    expect(resolveCanonicalActorUserId('user-123')).toBe('user-123');
  });

  it('prioritizes explicitUserId from context object', () => {
    const context: ActorResolutionContext = {
      explicitUserId: 'actor-alpha',
      channelUserId: 'tg-999',
      surface: 'telegram',
    };
    expect(resolveCanonicalActorUserId(context)).toBe('actor-alpha');
  });

  it('falls back to channelUserId when explicitUserId is not provided', () => {
    const context: ActorResolutionContext = {
      channelUserId: 'tg-999',
      surface: 'telegram',
    };
    expect(resolveCanonicalActorUserId(context)).toBe('tg-999');
  });

  it('resolves first valid configured user id when context has no identifiers', () => {
    config.allowedUserIds = ['admin-42', 'operator-10'];
    expect(resolveCanonicalActorUserId({})).toBe('admin-42');
    expect(resolveCanonicalActorUserId(null)).toBe('admin-42');
    expect(resolveCanonicalActorUserId(undefined)).toBe('admin-42');
  });

  it('falls back to default when allowedUserIds is empty', () => {
    config.allowedUserIds = [];
    expect(resolveCanonicalActorUserId({}, 'custom-fallback')).toBe('custom-fallback');
    expect(resolveCanonicalActorUserId({})).toBe('1');
  });
});
