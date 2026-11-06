import { AgentSwarmMeshService } from '../../../src/domain/ecosystem/infrastructure/external-agents/AgentSwarmMeshService.js';
import { type AgentPeerDescriptor, type TaskAuctionRequest } from '../../../src/domain/ecosystem/application/contracts/AgentSwarmMeshContract.js';

describe('AgentSwarmMeshService (F18.4 - A2A Mesh & Marketplace)', () => {
  let swarm: AgentSwarmMeshService;

  const agentAlpha: AgentPeerDescriptor = {
    agentId: 'agent-alpha',
    name: 'Alpha Code Analyzer',
    endpoint: 'http://localhost:8081',
    capabilities: ['code_analysis', 'ast_parsing'],
    pricePerTaskSatoshis: 150,
    maxConcurrency: 3,
    reputationScore: 85,
    status: 'available',
  };

  const agentBeta: AgentPeerDescriptor = {
    agentId: 'agent-beta',
    name: 'Beta Security Auditor',
    endpoint: 'http://localhost:8082',
    capabilities: ['security_audit', 'secret_scan'],
    pricePerTaskSatoshis: 200,
    maxConcurrency: 2,
    reputationScore: 90,
    status: 'available',
  };

  const agentGammaReserve: AgentPeerDescriptor = {
    agentId: 'agent-gamma',
    name: 'Gamma Reserve Auditor',
    endpoint: 'http://localhost:8083',
    capabilities: ['security_audit', 'code_analysis'],
    pricePerTaskSatoshis: 180,
    maxConcurrency: 1,
    reputationScore: 75,
    status: 'available',
  };

  beforeEach(() => {
    swarm = new AgentSwarmMeshService();
    swarm.registerPeer(agentAlpha);
    swarm.registerPeer(agentBeta);
    swarm.registerPeer(agentGammaReserve);
  });

  it('registers peers and exposes active fleet in registry', () => {
    const peers = swarm.listPeers();
    expect(peers.length).toBe(3);
    expect(swarm.getPeer('agent-alpha')?.capabilities).toContain('code_analysis');
  });

  it('auctions and executes a multi-task mission consolidating into an audit receipt', async () => {
    const tasks: TaskAuctionRequest[] = [
      {
        taskId: 'task-1',
        title: 'Parse AST for module X',
        description: 'Extract function declarations and call graphs',
        requiredCapabilities: ['code_analysis'],
        maxBudgetSatoshis: 200,
        maxTimeoutMs: 5000,
      },
      {
        taskId: 'task-2',
        title: 'Audit secret leakage in credentials',
        description: 'Verify no API keys are present in config files',
        requiredCapabilities: ['security_audit'],
        maxBudgetSatoshis: 250,
        maxTimeoutMs: 5000,
      },
      {
        taskId: 'task-3',
        title: 'Deep scan code dependencies',
        description: 'Examine npm lockfiles for vulnerabilities',
        requiredCapabilities: ['code_analysis'],
        maxBudgetSatoshis: 200,
        maxTimeoutMs: 5000,
      },
    ];

    const receipt = await swarm.executeMission('mission-audit-2026', tasks);

    expect(receipt.missionId).toBe('mission-audit-2026');
    expect(receipt.taskResults.length).toBe(3);
    expect(receipt.taskResults.every((t) => t.status === 'success')).toBe(true);
    expect(receipt.totalSatoshisSpent).toBeGreaterThan(0);
    expect(receipt.receiptHash).toHaveLength(64);
    expect(receipt.receiptId).toMatch(/^rcpt-swarm-[a-f0-9]{16}$/);
  });

  it('detects SLA breach, reduces reputation, and transparently substitutes with a reserve peer', async () => {
    // Custom runner where agent-beta forces an SLA breach on task-sec
    const customSwarm = new AgentSwarmMeshService({
      executionHandler: async (peer, task) => {
        if (peer.agentId === 'agent-beta') {
          return {
            output: null,
            executionTimeMs: 8000,
            tokensUsed: 100,
            forceSlaBreach: true,
          };
        }
        return {
          output: `Reserve completion by ${peer.name}`,
          executionTimeMs: 1200,
          tokensUsed: 250,
        };
      },
    });

    customSwarm.registerPeer({ ...agentBeta, reputationScore: 45 }); // Beta starting at 45 (wins auction over Gamma)
    customSwarm.registerPeer({ ...agentGammaReserve, reputationScore: 35 }); // Gamma reserve at 35

    const tasks: TaskAuctionRequest[] = [
      {
        taskId: 'task-sec',
        title: 'Emergency secret scan',
        description: 'Immediate scan required',
        requiredCapabilities: ['security_audit'],
        maxBudgetSatoshis: 300,
        maxTimeoutMs: 5000,
      },
    ];

    const receipt = await customSwarm.executeMission('mission-failover', tasks);

    // Beta suffered breach penalty: 45 - 25 = 20 (< 30 => quarantined)
    const beta = customSwarm.getPeer('agent-beta')!;
    expect(beta.reputationScore).toBe(20);
    expect(beta.status).toBe('quarantined');

    // Mission succeeded because Gamma took over as reserve
    expect(receipt.taskResults[0].status).toBe('success');
    expect(receipt.taskResults[0].agentId).toBe('agent-gamma');
    expect(receipt.taskResults[0].wasReplaced).toBe(true);
    expect(receipt.replacedAgentsCount).toBe(1);
  });

  it('is accessible and integrated with WorkerMeshService', () => {
    // Intentionally lazy require: keeps the mesh service import out of module load.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { WorkerMeshService } = require('../../../src/application/services/WorkerMeshService.js');
    const workerMesh = new WorkerMeshService({
      swarmMesh: swarm,
    });

    expect(workerMesh.getSwarmMesh()).toBe(swarm);
    expect(workerMesh.getSwarmMesh().listPeers().length).toBe(3);
  });
});
