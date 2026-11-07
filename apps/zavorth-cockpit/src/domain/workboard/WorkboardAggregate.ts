export type WorkboardCardStatus = 'backlog' | 'in_progress' | 'review' | 'done';
export type WorkboardPriority = 'low' | 'medium' | 'high' | 'critical';

export interface WorkboardCard {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly status: WorkboardCardStatus;
  readonly agent: string;
  readonly priority: WorkboardPriority;
  readonly sessionId?: string;
  readonly updatedAt: Date;
}

export class WorkboardAggregate {
  private readonly cards: Map<string, WorkboardCard>;

  constructor(initialCards: readonly WorkboardCard[] = []) {
    this.cards = new Map(initialCards.map((c) => [c.id, c]));
  }

  public getCards(): readonly WorkboardCard[] {
    return Array.from(this.cards.values()).sort(
      (a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()
    );
  }

  public getCardsByStatus(status: WorkboardCardStatus): readonly WorkboardCard[] {
    return this.getCards().filter((c) => c.status === status);
  }

  public addCard(card: WorkboardCard): WorkboardAggregate {
    const next = new Map(this.cards);
    next.set(card.id, card);
    return new WorkboardAggregate(Array.from(next.values()));
  }

  public moveCard(id: string, newStatus: WorkboardCardStatus): WorkboardAggregate {
    const card = this.cards.get(id);
    if (!card) return this;
    const updated: WorkboardCard = {
      ...card,
      status: newStatus,
      updatedAt: new Date(),
    };
    const next = new Map(this.cards);
    next.set(id, updated);
    return new WorkboardAggregate(Array.from(next.values()));
  }

  public removeCard(id: string): WorkboardAggregate {
    const next = new Map(this.cards);
    next.delete(id);
    return new WorkboardAggregate(Array.from(next.values()));
  }

  public static createDefault(): WorkboardAggregate {
    return new WorkboardAggregate([
      {
        id: 'task-001',
        title: 'Port OpenClaw Control UI to Zavorth DDD Layers',
        description: 'Rebuild navigation rail, session sidebar, and conversation stream with 0% DNA leakage.',
        status: 'in_progress',
        agent: 'Codebase Architect',
        priority: 'critical',
        sessionId: 'sharp-crab',
        updatedAt: new Date(Date.now() - 1000 * 60 * 30),
      },
      {
        id: 'task-002',
        title: 'Real Sessions Gallery & Zero Synthetic Mocks Audit',
        description: 'Eliminate hardcoded numbers and bind metrics directly to aggregate state.',
        status: 'in_progress',
        agent: 'Security Sentinel',
        priority: 'high',
        updatedAt: new Date(Date.now() - 1000 * 60 * 60),
      },
      {
        id: 'task-003',
        title: 'Model Fabric & Multi-Provider Secret Key Vault',
        description: 'Configure Anthropic, Gemini, OpenAI, and Local LLM endpoint routing rules.',
        status: 'backlog',
        agent: 'Runtime Engineer',
        priority: 'medium',
        updatedAt: new Date(Date.now() - 1000 * 60 * 120),
      },
      {
        id: 'task-004',
        title: 'Native Green Mascot & Design Token Architecture',
        description: 'Deploy ZavorthMascot across all views with responsive mood animations.',
        status: 'done',
        agent: 'Zavorth Core',
        priority: 'critical',
        updatedAt: new Date(Date.now() - 1000 * 60 * 360),
      },
    ]);
  }
}
