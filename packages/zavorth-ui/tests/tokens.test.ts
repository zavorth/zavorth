import { describe, expect, it } from 'vitest';
import { tokenVar } from '../src/tokens';

describe('token references', () => {
  it('builds a variable reference for a valid token name', () => {
    expect(tokenVar('--zv-alias-surface-canvas')).toBe('var(--zv-alias-surface-canvas)');
  });

  it('rejects a malformed token name instead of producing empty CSS', () => {
    expect(() => tokenVar('surface-canvas')).toThrow(/Invalid Zavorth token name/);
    expect(() => tokenVar('--zv-Alias-Surface')).toThrow(/Invalid Zavorth token name/);
  });
});
