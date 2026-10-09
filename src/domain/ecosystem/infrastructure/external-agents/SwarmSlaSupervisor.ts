import type { AgentPeerDescriptor } from '../../../../contracts/swarm/AgentSwarmMeshContract.js';

export interface SlaRecord {
  readonly agentId: string;
  successes: number;
  failures: number;
  slaBreaches: number;
}

export class SwarmSlaSupervisor {
  private readonly records = new Map<string, SlaRecord>();

  public registerAgent(agentId: string): void {
    if (!this.records.has(agentId)) {
      this.records.set(agentId, {
        agentId,
        successes: 0,
        failures: 0,
        slaBreaches: 0,
      });
    }
  }

  public recordSuccess(peer: AgentPeerDescriptor): void {
    const rec = this.getOrInit(peer.agentId);
    rec.successes += 1;
    // Reward reputation up to max 100
    peer.reputationScore = Math.min(100, peer.reputationScore + 2);
    if (peer.status === 'quarantined' && peer.reputationScore >= 50) {
      peer.status = 'available';
    }
  }

  public recordSlaBreach(peer: AgentPeerDescriptor): void {
    const rec = this.getOrInit(peer.agentId);
    rec.slaBreaches += 1;
    // Heavy penalty for SLA breach
    peer.reputationScore = Math.max(0, peer.reputationScore - 25);
    if (peer.reputationScore < 30) {
      peer.status = 'quarantined';
    }
  }

  public recordFailure(peer: AgentPeerDescriptor): void {
    const rec = this.getOrInit(peer.agentId);
    rec.failures += 1;
    peer.reputationScore = Math.max(0, peer.reputationScore - 15);
    if (peer.reputationScore < 30) {
      peer.status = 'quarantined';
    }
  }

  public getRecord(agentId: string): SlaRecord | null {
    return this.records.get(agentId) ?? null;
  }

  private getOrInit(agentId: string): SlaRecord {
    let rec = this.records.get(agentId);
    if (!rec) {
      rec = { agentId, successes: 0, failures: 0, slaBreaches: 0 };
      this.records.set(agentId, rec);
    }
    return rec;
  }
}
