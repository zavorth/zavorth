import type { RuntimeCapabilityStatePublication } from '../../../../contracts/runtime/RuntimeCapabilityDescriptor.js';
export type SystemLifecycleEvents = {
    'subsystem:registered': {
        readonly subsystemId: string;
        readonly sensitivity: string;
    };
    'capability:state': RuntimeCapabilityStatePublication;
    'config:proposed': {
        readonly proposalId: string;
        readonly subsystemId: string;
        readonly rationale?: string;
        readonly expectedOutcome?: string;
        readonly actorId?: string;
        readonly change?: Record<string, unknown>;
        readonly semanticDiff?: unknown;
    };
    'config:applied': {
        readonly proposalId: string;
        readonly subsystemId: string;
        readonly appliedAt: string;
        readonly choice?: string;
        readonly change?: Record<string, unknown>;
    };
    'config:rolled_back': {
        readonly proposalId: string;
        readonly subsystemId: string;
        readonly reason: string;
        readonly rolledBackAt?: string;
    };
    'grant:conceded': {
        readonly grantId: string;
        readonly namespace: string;
        readonly scope: string;
        readonly grantedBy?: string;
        readonly durationMinutes?: number;
    };
    'grant:revoked': {
        readonly grantId?: string;
        readonly namespace: string;
        readonly reason?: string;
        readonly count?: number;
    };
    'trust:graduated': {
        readonly entityId: string;
        readonly namespace: string;
        readonly previousTier: string;
        readonly newTier: string;
        readonly evidenceIds: readonly string[];
        readonly graduatedAt: string;
        readonly reason?: string;
    };
    'trust:demoted': {
        readonly entityId: string;
        readonly namespace: string;
        readonly previousTier: string;
        readonly newTier: string;
        readonly faultEventId?: string;
        readonly demotedAt: string;
        readonly reason: string;
    };
    'approval:expired': {
        readonly approvalId: string;
        readonly actionName: string;
    };
    'approval:decided': {
        readonly approvalId: string;
        readonly actionName: string;
        readonly choice: string;
    };
    'ui:extension_registered': {
        readonly id: string;
        readonly slot: string;
        readonly title: string;
    };
    'ui:extension_unregistered': {
        readonly id: string;
    };
    'ui:extension_failed': {
        readonly id: string;
        readonly slot?: string;
        readonly error: string;
    };
    'selfmod:canary_started': {
        readonly previewId: string;
        readonly durationMs: number;
    };
    'selfmod:canary_passed': {
        readonly previewId: string;
    };
    'selfmod:canary_failed': {
        readonly previewId: string;
        readonly reason: string;
        readonly diagnostic?: SystemLifecycleSelfHealingDiagnostic;
    };
    'selfmod:auto_heal_started': {
        readonly incidentId: string;
        readonly previewId: string;
        readonly attempt: number;
        readonly maxAttempts: number;
        readonly reason: string;
    };
    'selfmod:auto_heal_succeeded': {
        readonly incidentId: string;
        readonly previewId: string;
        readonly newPreviewId?: string;
        readonly attempt: number;
        readonly lesson?: unknown;
    };
    'selfmod:auto_heal_exhausted': {
        readonly incidentId: string;
        readonly previewId: string;
        readonly totalAttempts: number;
        readonly finalError: string;
    };
    'subagent:spawned': {
        readonly jobId: string;
        readonly taskName: string;
        readonly parentSessionId?: string;
    };
    'subagent:completed': {
        readonly jobId: string;
        readonly taskName: string;
        readonly durationMs: number;
        readonly result?: unknown;
    };
    'subagent:failed': {
        readonly jobId: string;
        readonly taskName: string;
        readonly durationMs: number;
        readonly error: string;
    };
    'mod:registered': {
        readonly id: string;
        readonly name: string;
        readonly hooks: readonly string[];
    };
    'mod:roster_changed': {
        readonly id: string;
        readonly name: string;
        readonly hooks: readonly string[];
    };
    'mod:failure': {
        readonly id: string;
        readonly event: string;
        readonly error: string;
    };
    'whatsapp:qr': {
        readonly qr: string;
        readonly dataUrl?: string;
        readonly timestamp?: string;
    };
    'whatsapp:connected': {
        readonly jid?: string;
    };
    'whatsapp:disconnected': {
        readonly reason?: string;
    };
    'delegation.started': Record<string, unknown>;
    'delegation.tick': Record<string, unknown>;
    'delegation.heartbeat': Record<string, unknown>;
    'delegation.completed': Record<string, unknown>;
    'delegation.failed': Record<string, unknown>;
};
export interface SystemLifecycleSelfHealingDiagnostic {
    readonly previewId: string;
    readonly triggeredAt: string;
    readonly reason: string;
    readonly rolledBack: boolean;
    readonly errors: readonly string[];
    readonly modifiedFiles?: readonly string[];
    readonly originalCode?: Record<string, string>;
    readonly failedCode?: Record<string, string>;
    readonly incidentId?: string;
}
export type SystemLifecycleEventKey = keyof SystemLifecycleEvents;
export declare const SYSTEM_LIFECYCLE_EVENT_KEYS: readonly SystemLifecycleEventKey[];
export type SystemLifecycleEventHandler<E extends SystemLifecycleEventKey> = (payload: SystemLifecycleEvents[E]) => void | Promise<void>;
export declare class SystemLifecycleBus {
    static getInstance(): SystemLifecycleBus;
    private readonly listeners;
    on<E extends SystemLifecycleEventKey>(event: E, handler: SystemLifecycleEventHandler<E>): () => void;
    subscribe<E extends SystemLifecycleEventKey>(event: E, handler: SystemLifecycleEventHandler<E>): () => void;
    emit<E extends SystemLifecycleEventKey>(event: E, payload: SystemLifecycleEvents[E]): Promise<void>;
    publish<E extends SystemLifecycleEventKey>(event: E, payload: SystemLifecycleEvents[E]): Promise<void>;
    listenerCount(event?: SystemLifecycleEventKey): number;
    clear(): void;
}
export declare function getSystemLifecycleBus(): SystemLifecycleBus;
export declare function resetSystemLifecycleBus(): void;
