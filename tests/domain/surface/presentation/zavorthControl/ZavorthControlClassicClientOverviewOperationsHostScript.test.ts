import { getZavorthControlClassicClientOverviewOperationsHostScript } from '../../../../../src/domain/surface/presentation/zavorthControl/ZavorthControlClassicClientOverviewOperationsHostScript.js';

// Contention budget: these suites build the full ZavorthControlService graph
// (giant fixture + import graph). They take 1-2 minutes each even solo; under
// full-group parallel workers the budget must cover starvation.
jest.setTimeout(600000);

describe('ZavorthControlClassicClientOverviewOperationsHostScript', () => {
  it('renders explicit maintenance priority context for Node Mesh-triggered automation', () => {
    const script = getZavorthControlClassicClientOverviewOperationsHostScript();

    expect(script).toContain('maintenanceAutomation.lastTriggerSource === \'priority\'');
    expect(script).toContain('maintenanceAutomation.lastPriorityReason');
    expect(script).toContain('prioritized');
    expect(script).toContain('Priority: ');
  });

  it('renders native channel doctor status in the operations host card', () => {
    const script = getZavorthControlClassicClientOverviewOperationsHostScript();

    expect(script).toContain('channelProviderDoctor');
    expect(script).toContain('Native channel doctor');
    expect(script).toContain('npm run test:channels:smoke');
    expect(script).toContain('Slack native');
    expect(script).toContain('WhatsApp Cloud API');
  });

  it('renders remote transport doctor status in the operations host card', () => {
    const script = getZavorthControlClassicClientOverviewOperationsHostScript();

    expect(script).toContain('remoteTransportDoctor');
    expect(script).toContain('Remote transport doctor');
    expect(script).toContain('npm run test:transports:smoke');
    expect(script).toContain('Flows: ');
  });
});
