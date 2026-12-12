/**
 * Cockpit parity evidence (ADR-058 Fase 3): gateway-protocol.
 *
 * The canonical package at packages/gateway-protocol is the successor of
 * apps/zavorth-cockpit/packages/gateway-protocol (byte-identical sources at
 * audit time). The handshake identity contract is the boundary every cockpit
 * client crossed first, so its client ids and native-app policy helper are
 * pinned here.
 */
import { describe, expect, it } from '@jest/globals';
import {
  GATEWAY_CLIENT_IDS,
  GATEWAY_CLIENT_MODES,
  isNativeAppUiClient,
} from '@zavorth/gateway-protocol/client-info';

describe('gateway-protocol parity (cockpit successor)', () => {
  it('keeps canonical client ids stable across the handshake boundary', () => {
    expect(GATEWAY_CLIENT_IDS.WEBCHAT_UI).toBe('webchat-ui');
    expect(GATEWAY_CLIENT_IDS.CONTROL_UI).toBe('zavorth-control-ui');
    expect(GATEWAY_CLIENT_IDS.LINUX_APP).toBe('zavorth-linux');
    expect(GATEWAY_CLIENT_IDS.NODE_HOST).toBe('node-host');
    expect(GATEWAY_CLIENT_MODES.UI).toBe('ui');
  });

  it('admits only native app ids in ui mode as native app clients', () => {
    expect(isNativeAppUiClient({ id: GATEWAY_CLIENT_IDS.LINUX_APP, mode: GATEWAY_CLIENT_MODES.UI })).toBe(true);
    expect(isNativeAppUiClient({ id: GATEWAY_CLIENT_IDS.MACOS_APP, mode: GATEWAY_CLIENT_MODES.UI })).toBe(true);
    expect(isNativeAppUiClient({ id: GATEWAY_CLIENT_IDS.CLI, mode: GATEWAY_CLIENT_MODES.UI })).toBe(false);
    expect(isNativeAppUiClient({ id: GATEWAY_CLIENT_IDS.LINUX_APP, mode: GATEWAY_CLIENT_MODES.BACKEND })).toBe(false);
    expect(isNativeAppUiClient(undefined)).toBe(false);
  });
});
