export type UiExtensionSlot =
  | 'desktop.sidebar'
  | 'desktop.card'
  | 'desktop.modal'
  | 'dashboard.tab'
  | 'dashboard.widget';

export interface UiExtensionDescriptor<TProps = Record<string, unknown>> {
  readonly id: string;
  readonly slot: UiExtensionSlot;
  readonly title: string;
  readonly component?: unknown;
  readonly render?: (props: TProps) => unknown;
  readonly metadata?: Readonly<Record<string, unknown>>;
  readonly enabled?: boolean;
}

export interface UiExtensionFailureEvent {
  readonly id: string;
  readonly slot: UiExtensionSlot;
  readonly error: string;
  readonly timestamp: string;
}
