export type StandardUiExtensionSlot = 'desktop.sidebar' | 'desktop.card' | 'desktop.modal' | 'dashboard.tab' | 'dashboard.widget';
export type UiExtensionSlot = StandardUiExtensionSlot | (string & Record<never, never>);
export interface UiExtensionDescriptor<TProps = Record<string, unknown>> {
    readonly id: string;
    readonly slot: UiExtensionSlot;
    readonly title: string;
    /** Optional human-readable description surfaced by the persistent extension registry. */
    readonly description?: string;
    readonly component?: unknown;
    /** Optional component source compiled at render time (persistent extensions). */
    readonly componentCode?: string;
    readonly render?: (props: TProps) => unknown;
    readonly metadata?: Readonly<Record<string, unknown>>;
    readonly enabled?: boolean;
    /** ISO timestamps recorded by the persistent extension registry (HTTP registration). */
    readonly createdAt?: string;
    readonly updatedAt?: string;
}
export interface UiExtensionFailureEvent {
    readonly id: string;
    readonly slot: UiExtensionSlot;
    readonly error: string;
    readonly timestamp: string;
}
