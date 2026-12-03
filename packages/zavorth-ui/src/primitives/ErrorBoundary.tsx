import { Component, type ErrorInfo, type ReactNode } from 'react';
import { FailureCard } from './FailureCard';

export interface ErrorBoundaryFallbackProps {
  readonly error: Error;
  readonly reset: () => void;
}

export interface ErrorBoundaryProps {
  readonly children: ReactNode;
  readonly fallback?: ((props: ErrorBoundaryFallbackProps) => ReactNode) | undefined;
  readonly boundaryName?: string | undefined;
  readonly onError?: ((error: Error, info: ErrorInfo) => void) | undefined;
  readonly autoRecoverTransient?: boolean | undefined;
}

interface ErrorBoundaryState {
  readonly error: Error | null;
}

const TRANSIENT_LOOKUP_RACE_REGEX = /(useClientLookup|tapClient(Lookup|Resource)).*out of bounds/;
const MAX_AUTO_RECOVERY_ATTEMPTS = 3;
const AUTO_RECOVERY_WINDOW_MS = 5000;

function reportHostRendererError(payload: {
  readonly boundary: string;
  readonly message: string;
  readonly componentStack: string;
}): void {
  try {
    if (typeof window !== 'undefined') {
      const desktop = (window as unknown as {
        zavorthDesktop?: {
          reportRendererError?: (data: unknown) => void;
        };
      }).zavorthDesktop;
      desktop?.reportRendererError?.({
        boundary: payload.boundary,
        message: payload.message,
        componentStack: payload.componentStack,
        url: window.location.href,
      });
    }
  } catch {
    // Logging boundary failures must never throw
  }
}

/**
 * Universal error boundary catching renderer runtime exceptions,
 * reporting diagnostic stacks to host runtime, and offering recovery.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public override state: ErrorBoundaryState = { error: null };

  private recoveryAttempts = 0;
  private recoveryWindowStart = 0;
  private recoveryTimer: ReturnType<typeof setTimeout> | null = null;

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  public override componentDidCatch(error: Error, info: ErrorInfo): void {
    const boundaryLabel = this.props.boundaryName || 'unlabeled';

    reportHostRendererError({
      boundary: boundaryLabel,
      message: error.message,
      componentStack: info.componentStack || '',
    });

    this.props.onError?.(error, info);

    if (
      this.props.autoRecoverTransient !== false &&
      TRANSIENT_LOOKUP_RACE_REGEX.test(error.message) &&
      this.shouldAttemptAutoRecovery()
    ) {
      this.scheduleAutoRecovery();
    }
  }

  public override componentWillUnmount(): void {
    if (this.recoveryTimer !== null) {
      clearTimeout(this.recoveryTimer);
      this.recoveryTimer = null;
    }
  }

  public reset = (): void => {
    if (this.recoveryTimer !== null) {
      clearTimeout(this.recoveryTimer);
      this.recoveryTimer = null;
    }
    this.recoveryAttempts = 0;
    this.setState({ error: null });
  };

  private shouldAttemptAutoRecovery(): boolean {
    const now = Date.now();
    if (this.recoveryAttempts === 0 || now - this.recoveryWindowStart >= AUTO_RECOVERY_WINDOW_MS) {
      this.recoveryWindowStart = now;
      this.recoveryAttempts = 0;
    }
    this.recoveryAttempts += 1;
    return this.recoveryAttempts <= MAX_AUTO_RECOVERY_ATTEMPTS;
  }

  private scheduleAutoRecovery(): void {
    if (this.recoveryTimer !== null) {
      clearTimeout(this.recoveryTimer);
    }
    this.recoveryTimer = setTimeout(() => {
      this.recoveryTimer = null;
      this.setState({ error: null });
    }, 0);
  }

  public override render(): ReactNode {
    const { error } = this.state;
    if (!error) {
      return this.props.children;
    }

    if (this.props.fallback) {
      return this.props.fallback({ error, reset: this.reset });
    }

    return (
      <FailureCard
        variant="inline"
        errorText={error.message}
        onAction={(action) => {
          if (action === 'retry') {
            this.reset();
          }
        }}
      />
    );
  }
}

/**
 * High-level application crash wrapper displaying a full-viewport modal card.
 */
export function RootErrorBoundary({ children }: { readonly children: ReactNode }): ReactNode {
  return (
    <ErrorBoundary
      boundaryName="root"
      fallback={({ error, reset }) => (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 'var(--zv-space-6)',
            backgroundColor: 'var(--zv-alias-surface-canvas)',
            zIndex: 999999,
          }}
        >
          <FailureCard
            variant="modal"
            errorText={error.stack || error.message}
            onAction={(action) => {
              if (action === 'retry') {
                reset();
              }
            }}
          />
        </div>
      )}
    >
      {children}
    </ErrorBoundary>
  );
}

/**
 * Transparent error boundary for overlay windows.
 * Renders nothing on error so the native host window deadman takes it off-screen.
 */
export class OverlayErrorBoundary extends Component<
  { readonly children: ReactNode; readonly boundaryName?: string | undefined },
  { readonly failed: boolean }
> {
  public override state = { failed: false };

  public static getDerivedStateFromError(): { readonly failed: boolean } {
    return { failed: true };
  }

  public override componentDidCatch(error: Error, info: ErrorInfo): void {
    reportHostRendererError({
      boundary: `overlay:${this.props.boundaryName || 'window'}`,
      message: error.message,
      componentStack: info.componentStack || '',
    });
  }

  public override render(): ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}

export interface ExtensionErrorBoundaryProps {
  readonly extensionId: string;
  readonly slot?: string | undefined;
  readonly children: ReactNode;
  readonly fallback?: ReactNode | undefined;
}

/**
 * Sandboxed error boundary protecting the application from third-party extension failures.
 */
export class ExtensionErrorBoundary extends Component<
  ExtensionErrorBoundaryProps,
  { readonly error: Error | null }
> {
  public override state: { readonly error: Error | null } = { error: null };

  public static getDerivedStateFromError(error: Error): { readonly error: Error } {
    return { error };
  }

  public override componentDidCatch(error: Error, info: ErrorInfo): void {
    reportHostRendererError({
      boundary: `extension:${this.props.extensionId}`,
      message: error.message,
      componentStack: info.componentStack || '',
    });
  }

  public override render(): ReactNode {
    const { error } = this.state;
    if (!error) {
      return this.props.children;
    }

    if (this.props.fallback) {
      return this.props.fallback;
    }

    return (
      <div
        style={{
          padding: 'var(--zv-space-3)',
          borderRadius: 'var(--zv-radius-md)',
          backgroundColor: 'var(--zv-alias-danger-soft)',
          border: '1px solid var(--zv-alias-border-danger)',
          color: 'var(--zv-alias-text-danger)',
          fontSize: 'var(--zv-font-size-xs)',
        }}
      >
        <strong>Extension error: {this.props.extensionId}</strong>
        <p style={{ margin: 'var(--zv-space-1) 0 0' }}>{error.message}</p>
      </div>
    );
  }
}
