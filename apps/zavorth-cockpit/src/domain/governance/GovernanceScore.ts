export type GovernancePosture = 'governed' | 'supervised' | 'unmonitored';

export class GovernanceScore {
  public constructor(
    public readonly score: number,
    public readonly posture: GovernancePosture,
    public readonly activeBlockers: number,
    public readonly auditedEventsCount: number,
  ) {}

  public static calculate(activeBlockers: number, auditedEventsCount: number): GovernanceScore {
    if (activeBlockers > 0) {
      return new GovernanceScore(Math.max(40, 90 - activeBlockers * 15), 'supervised', activeBlockers, auditedEventsCount);
    }
    return new GovernanceScore(100, 'governed', 0, auditedEventsCount);
  }

  public isHealthy(): boolean {
    return this.score >= 80 && this.posture === 'governed';
  }
}
