import type { SecureStorageService } from '../../../application/services/SecureStorageService.js';

/**
 * Conversation-driven capability connection configuration governed by the
 * JSON Schema the MCP server or the provider advertising its own config.
 * No code specific to any system; fields are read straight from the schema.
 */
export type CapabilityConnectionField = {
  name: string;
  label: string;
  type: 'string' | 'secret' | 'number' | 'boolean' | 'enum';
  required: boolean;
  enum?: string[];
  description?: string;
};

export type CapabilityConnectionStep = {
  id: string;
  field: CapabilityConnectionField;
  prompt: string;
};

export type CapabilityConnectionState = {
  serverId: string;
  providerLabel?: string | null;
  steps: CapabilityConnectionStep[];
  currentIndex: number;
  answers: Record<string, unknown>;
  secrets: Record<string, string>;
  errors: Record<string, string>;
};

export type CapabilityConnectionPlan = {
  save: {
    target: string;
    config: Record<string, unknown>;
  };
  secrets: Array<{ ref: string; value: string }>;
};

/**
 * Creates a wizard session for a capability server whose config schema
 * is declared by the provider.
 */
export class CapabilityConnectionWizardService {
  private readonly sessions = new Map<string, CapabilityConnectionState>();

  private readonly storage: Pick<SecureStorageService, 'readSecret' | 'writeSecret'> | null;

  constructor(options: { secureStorage?: Pick<SecureStorageService, 'readSecret' | 'writeSecret'> | null } = {}) {
    this.storage = options.secureStorage || null;
  }

  public start(input: {
    serverId: string;
    label?: string | null;
    schema: {
      type: 'object';
      properties?: Record<string, { type?: string; title?: string; description?: string; enum?: string[] }>;
      required?: string[];
    };
  }): CapabilityConnectionState {
    const session: CapabilityConnectionState = {
      serverId: input.serverId,
      providerLabel: input.label || null,
      steps: buildStepsFromSchema(input.schema),
      currentIndex: 0,
      answers: {},
      secrets: {},
      errors: {},
    };
    this.sessions.set(input.serverId, session);
    return session;
  }

  public answer(serverId: string, fieldName: string, value: unknown): CapabilityConnectionState {
    const session = this.sessions.get(serverId);
    if (!session) throw new Error(`No wizard session for ${serverId}`);
    if (session.currentIndex >= session.steps.length) throw new Error('wizard already complete');

    const step = session.steps[session.currentIndex];
    if (step.field.name !== fieldName) {
      session.errors[fieldName] = `expected answer for "${step.field.name}" first`;
      return session;
    }

    if (step.field.type === 'secret') {
      const stored = String(value || '');
      if (!stored) session.errors[fieldName] = 'secret required';
      const ref = `vault://capability/${serverId}/${fieldName}`;
      if (this.storage) this.storage.writeSecret(ref, stored);
      session.secrets[fieldName] = ref;
      session.answers[fieldName] = ref;
    } else {
      session.answers[fieldName] = value ?? null;
    }

    session.currentIndex += 1;
    return session;
  }

  public snapshot(serverId: string): CapabilityConnectionState | null {
    const session = this.sessions.get(serverId);
    return session ? { ...session, steps: [...session.steps] } : null;
  }

  public finish(serverId: string): CapabilityConnectionPlan {
    const session = this.sessions.get(serverId);
    if (!session) throw new Error(`No wizard session for ${serverId}`);
    if (session.currentIndex < session.steps.length) {
      throw new Error('wizard not finished');
    }
    this.sessions.delete(serverId);
    const secrets = Object.entries(session.secrets).map(([field, ref]) => ({
      ref,
      value: `vault://capability/${serverId}/${field}`,
    }));
    return {
      save: {
        target: `capabilities.connections[${serverId}]`,
        config: session.answers,
      },
      secrets,
    };
  }

  public dryRun(serverId: string, candidate: Record<string, unknown>): { ok: boolean; missing: string[] } {
    const session = this.sessions.get(serverId);
    if (!session) throw new Error(`No wizard session for ${serverId}`);
    const missing: string[] = [];
    for (const step of session.steps) {
      if (step.field.required && candidate[step.field.name] === undefined) {
        missing.push(step.field.name);
      }
    }
    return { ok: missing.length === 0, missing };
  }
}

function buildStepsFromSchema(schema: {
  type: 'object';
  properties?: Record<string, { type?: string; title?: string; description?: string; enum?: string[] }>;
  required?: string[];
}): CapabilityConnectionStep[] {
  const props = schema.properties || {};
  const required = new Set(schema.required || []);
  return Object.entries(props).map(([name, prop]) => {
    const isSecret = /token|secret|password|credential|api[_-]?key/i.test(name + ' ' + (prop.title || '') + ' ' + (prop.description || ''));
    return {
      id: name,
      field: {
        name,
        label: prop.title || name,
        type: isSecret ? 'secret' : prop.type === 'number' ? 'number' : prop.enum ? 'enum' : 'string',
        required: required.has(name),
        enum: prop.enum,
        description: prop.description,
      },
      prompt: prop.description || prop.title || `Field: ${name}`,
    };
  });
}
