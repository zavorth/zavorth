import { isWebAppRuntimeRouteAdmitted } from '../../../../../src/domain/surface/presentation/web-app/WebAppRuntimeRouteAdmissionPolicy.js';

describe('WebAppRuntimeRouteAdmissionPolicy', () => {
  it('admits the MIGRATE namespaces on the authenticated web app path', () => {
    expect(isWebAppRuntimeRouteAdmitted('GET', '/api/marketplace/toolsets')).toBe(true);
    expect(isWebAppRuntimeRouteAdmitted('POST', '/api/marketplace/skills/locks')).toBe(true);
    expect(isWebAppRuntimeRouteAdmitted('GET', '/api/external-agents/catalog')).toBe(true);
    expect(isWebAppRuntimeRouteAdmitted('POST', '/api/external-agents/connect')).toBe(true);
    expect(isWebAppRuntimeRouteAdmitted('GET', '/api/channels/status')).toBe(true);
    expect(isWebAppRuntimeRouteAdmitted('POST', '/api/channels/configure')).toBe(true);
    expect(isWebAppRuntimeRouteAdmitted('GET', '/api/studio/media/adapters')).toBe(true);
    expect(isWebAppRuntimeRouteAdmitted('POST', '/api/studio/media/generate')).toBe(true);
    expect(isWebAppRuntimeRouteAdmitted('GET', '/api/retrieval/link-preview')).toBe(true);
    expect(isWebAppRuntimeRouteAdmitted('POST', '/api/retrieval/captures')).toBe(true);
    expect(isWebAppRuntimeRouteAdmitted('GET', '/api/transcription/sessions')).toBe(true);
    expect(isWebAppRuntimeRouteAdmitted('POST', '/api/transcription/sessions')).toBe(true);
  });

  it('keeps the observability trajectory route read-only', () => {
    expect(isWebAppRuntimeRouteAdmitted('GET', '/api/observability/trajectory')).toBe(true);
    expect(isWebAppRuntimeRouteAdmitted('POST', '/api/observability/trajectory')).toBe(false);
    expect(isWebAppRuntimeRouteAdmitted('DELETE', '/api/observability/trajectory')).toBe(false);
  });

  it('denies the retired route candidates by exact method and path', () => {
    expect(isWebAppRuntimeRouteAdmitted('GET', '/api/runtime/bot-screen')).toBe(false);
    expect(isWebAppRuntimeRouteAdmitted('POST', '/api/runtime/bot-screen')).toBe(false);
    expect(isWebAppRuntimeRouteAdmitted('GET', '/api/retrieval/captures')).toBe(false);
    expect(isWebAppRuntimeRouteAdmitted('GET', '/api/channels/whatsapp/status')).toBe(false);
  });

  it('excludes the plugin kernel and webhook ingress namespaces', () => {
    expect(isWebAppRuntimeRouteAdmitted('GET', '/api/plugins/kernel')).toBe(false);
    expect(isWebAppRuntimeRouteAdmitted('GET', '/api/plugins/kernel/health')).toBe(false);
    expect(isWebAppRuntimeRouteAdmitted('POST', '/api/plugins/kernel/toggle')).toBe(false);
    expect(isWebAppRuntimeRouteAdmitted('POST', '/api/plugins/kernel/reload')).toBe(false);
    expect(isWebAppRuntimeRouteAdmitted('POST', '/api/webhooks')).toBe(false);
    expect(isWebAppRuntimeRouteAdmitted('POST', '/api/webhooks/stripe')).toBe(false);
  });

  it('keeps the previously admitted web app namespaces reachable', () => {
    expect(isWebAppRuntimeRouteAdmitted('GET', '/api/web/state')).toBe(true);
    expect(isWebAppRuntimeRouteAdmitted('GET', '/api/templates')).toBe(true);
    expect(isWebAppRuntimeRouteAdmitted('GET', '/api/surface')).toBe(true);
    expect(isWebAppRuntimeRouteAdmitted('GET', '/api/sessions')).toBe(true);
    expect(isWebAppRuntimeRouteAdmitted('GET', '/api/memory')).toBe(true);
    expect(isWebAppRuntimeRouteAdmitted('GET', '/api/identity')).toBe(true);
    expect(isWebAppRuntimeRouteAdmitted('GET', '/api/runtimes')).toBe(true);
    expect(isWebAppRuntimeRouteAdmitted('GET', '/api/approvals')).toBe(true);
  });

  it('does not widen admission beyond the owned namespaces', () => {
    expect(isWebAppRuntimeRouteAdmitted('GET', '/api/value-hub')).toBe(false);
    expect(isWebAppRuntimeRouteAdmitted('GET', '/api/auth')).toBe(false);
    expect(isWebAppRuntimeRouteAdmitted('GET', '/api/learning-loop')).toBe(false);
    expect(isWebAppRuntimeRouteAdmitted('GET', '/')).toBe(false);
    expect(isWebAppRuntimeRouteAdmitted('GET', '')).toBe(false);
  });
});
