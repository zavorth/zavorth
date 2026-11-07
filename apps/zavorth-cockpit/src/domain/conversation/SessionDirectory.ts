export interface SessionItem {
  readonly id: string;
  readonly title: string;
  readonly subtitle?: string;
  readonly group: string;
  readonly updatedAt: number;
  readonly badge?: string;
}

export interface SessionGroup {
  readonly groupKey: string;
  readonly label: string;
  readonly isCollapsed: boolean;
  readonly items: readonly SessionItem[];
}

export class SessionDirectory {
  public constructor(public readonly groups: readonly SessionGroup[]) {}

  public getAllSessions(): readonly SessionItem[] {
    return this.groups.flatMap((g) => g.items);
  }

  public static createDefault(): SessionDirectory {
    return new SessionDirectory([
      {
        groupKey: 'OUTRAS',
        label: 'OUTRAS',
        isCollapsed: false,
        items: [
          {
            id: 'sharp-crab-dd18d3ad5b6948c98e9c46e318de6829',
            title: 'sharp-crab',
            subtitle: 'Greeting',
            group: 'OUTRAS',
            updatedAt: Date.now(),
          },
        ],
      },
      {
        groupKey: 'CLAUDE_CODE',
        label: 'CLAUDE CODE',
        isCollapsed: false,
        items: [],
      },
      {
        groupKey: 'DEV_WORKSPACE',
        label: 'DEV WORKSPACE',
        isCollapsed: false,
        items: [
          {
            id: 'sess_cmd_model_ref',
            title: '<command-name>/model/<co...',
            subtitle: 'Model routing probe',
            group: 'DEV_WORKSPACE',
            updatedAt: Date.now() - 3600000,
          },
          {
            id: 'sess_cmd_model_exec',
            title: '<command-name>/model/<co...',
            subtitle: 'Execution pipeline check',
            group: 'DEV_WORKSPACE',
            updatedAt: Date.now() - 7200000,
          },
        ],
      },
    ]);
  }

  public withNewSession(session: SessionItem): SessionDirectory {
    const existingGroup = this.groups.find((g) => g.groupKey === session.group);
    if (!existingGroup) {
      const newGroup: SessionGroup = {
        groupKey: session.group,
        label: session.group,
        isCollapsed: false,
        items: [session],
      };
      return new SessionDirectory([newGroup, ...this.groups]);
    }

    const updatedGroups = this.groups.map((g) => {
      if (g.groupKey === session.group) {
        return {
          ...g,
          items: [session, ...g.items.filter((item) => item.id !== session.id)],
        };
      }
      return g;
    });

    return new SessionDirectory(updatedGroups);
  }

  public toggleGroupCollapse(groupKey: string): SessionDirectory {
    const updated = this.groups.map((g) =>
      g.groupKey === groupKey ? { ...g, isCollapsed: !g.isCollapsed } : g,
    );
    return new SessionDirectory(updated);
  }
}
