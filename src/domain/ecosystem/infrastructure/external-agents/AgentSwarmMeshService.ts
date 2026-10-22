import * as crypto from 'node:crypto';
import type {
  AgentPeerDescriptor,
  TaskAuctionRequest,
  TaskExecutionResult,
  SwarmConsolidationReceipt,
} from '../../../../contracts/swarm/AgentSwarmMeshContract.js';
import { SwarmSlaSupervisor } from './SwarmSlaSupervisor.js';
import { A2ATaskMarketplaceService } from './A2ATaskMarketplaceService.js';
import type { SparkRegistryService } from '../../../sparks/application/services/SparkRegistryService.js';

export type PeerExecutionHandler = (
  peer: AgentPeerDescriptor,
  task: TaskAuctionRequest,
) => Promise<{ output: unknown; executionTimeMs: number; tokensUsed: number; forceSlaBreach?: boolean }>;

export class AgentSwarmMeshService {
  private readonly peers = new Map<string, AgentPeerDescriptor>();
  private readonly slaSupervisor: SwarmSlaSupervisor;
  private readonly marketplace: A2ATaskMarketplaceService;
  private readonly executionHandler?: PeerExecutionHandler;
  private readonly sparkRegistry?: SparkRegistryService;

  constructor(options?: {
    slaSupervisor?: SwarmSlaSupervisor;
    marketplace?: A2ATaskMarketplaceService;
    executionHandler?: PeerExecutionHandler;
    sparkRegistry?: SparkRegistryService;
  }) {
    this.slaSupervisor = options?.slaSupervisor ?? new SwarmSlaSupervisor();
    this.marketplace = options?.marketplace ?? new A2ATaskMarketplaceService();
    this.executionHandler = options?.executionHandler;
    this.sparkRegistry = options?.sparkRegistry;
    if (this.sparkRegistry) {
      this.syncSparks();
    }
  }


  public syncSparks(): void {
    if (!this.sparkRegistry) return;
    const sparkPeers = this.sparkRegistry.toSwarmPeers();
    for (const peer of sparkPeers) {
      if (!this.peers.has(peer.agentId)) {
        this.registerPeer(peer);
      }
    }
  }

  public registerPeer(peer: AgentPeerDescriptor): void {
    this.peers.set(peer.agentId, { ...peer });
    this.slaSupervisor.registerAgent(peer.agentId);
  }

  public getPeer(agentId: string): AgentPeerDescriptor | null {
    return this.peers.get(agentId) ?? null;
  }

  public listPeers(): AgentPeerDescriptor[] {
    return Array.from(this.peers.values());
  }

  public getSlaSupervisor(): SwarmSlaSupervisor {
    return this.slaSupervisor;
  }

  public async executeMission(
    missionId: string,
    tasks: readonly TaskAuctionRequest[],
  ): Promise<SwarmConsolidationReceipt> {
    const taskResults: TaskExecutionResult[] = [];
    const agentsUsed = new Set<string>();
    let replacedAgentsCount = 0;
    let totalSatoshisSpent = 0;

    for (const task of tasks) {
      let attempts = 0;
      let taskSettled = false;

      while (!taskSettled && attempts < 3) {
        attempts += 1;
        const availablePeers = this.listPeers().filter((p) => p.status === 'available');
        const auction = this.marketplace.holdAuction(task, availablePeers);

        if (!auction) {
          taskResults.push({
            taskId: task.taskId,
            agentId: 'none',
            status: 'failure',
            output: null,
            executionTimeMs: 0,
            tokensUsed: 0,
            proofHash: '0000000000000000000000000000000000000000000000000000000000000000',
          });
          break;
        }

        const assignedPeer = this.getPeer(auction.winningBid.agentId)!;
        agentsUsed.add(assignedPeer.agentId);
        assignedPeer.status = 'busy';

        try {
          let execResult: { output: unknown; executionTimeMs: number; tokensUsed: number; forceSlaBreach?: boolean };

          if (this.executionHandler) {
            execResult = await this.executionHandler(assignedPeer, task);
          } else {
            execResult = {
              output: `Task ${task.taskId} executed successfully by ${assignedPeer.name}`,
              executionTimeMs: 1500,
              tokensUsed: 350,
            };
          }

          if (execResult.forceSlaBreach || execResult.executionTimeMs > auction.winningBid.slaGuaranteeMs) {
            // SLA breach detected!
            this.slaSupervisor.recordSlaBreach(assignedPeer);
            assignedPeer.status = assignedPeer.reputationScore < 30 ? 'quarantined' : 'available';
            replacedAgentsCount += 1;
            // Retry with a reserve agent
            continue;
          }

          // Success
          this.slaSupervisor.recordSuccess(assignedPeer);
          assignedPeer.status = 'available';
          totalSatoshisSpent += auction.winningBid.offeredPriceSatoshis;

          const proofHash = crypto
            .createHash('sha256')
            .update(`${task.taskId}:${assignedPeer.agentId}:${JSON.stringify(execResult.output)}`)
            .digest('hex');

          taskResults.push({
            taskId: task.taskId,
            agentId: assignedPeer.agentId,
            status: 'success',
            output: execResult.output,
            executionTimeMs: execResult.executionTimeMs,
            tokensUsed: execResult.tokensUsed,
            proofHash,
            wasReplaced: attempts > 1,
          });

          taskSettled = true;
        } catch {
          this.slaSupervisor.recordFailure(assignedPeer);
          assignedPeer.status = assignedPeer.reputationScore < 30 ? 'quarantined' : 'available';
          replacedAgentsCount += 1;
        }
      }
    }

    const timestamp = new Date().toISOString();
    const payload = JSON.stringify({
      missionId,
      results: taskResults.map((r) => ({ taskId: r.taskId, status: r.status, hash: r.proofHash })),
      totalSatoshisSpent,
      timestamp,
    });
    const receiptHash = crypto.createHash('sha256').update(payload).digest('hex');
    const receiptId = `rcpt-swarm-${receiptHash.slice(0, 16)}`;

    return {
      receiptId,
      missionId,
      taskResults,
      totalSatoshisSpent,
      agentsUsed: Array.from(agentsUsed),
      replacedAgentsCount,
      receiptHash,
      completedAt: timestamp,
    };
  }
}
