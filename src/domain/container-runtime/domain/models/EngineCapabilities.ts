/**
 * EngineCapabilities — what a ContainerEngine can actually do. Used by the
 * selector to pick the best engine for a job, never to gate features behind
 * hardcoded engine names.
 */
export interface EngineCapabilities {
  readonly exec: boolean; // can run one-shot commands
  readonly attach: boolean; // can stream stdin/stdout/stderr
  readonly snapshot: boolean; // can checkpoint/restore
  readonly desktop: boolean; // can run graphical desktop (VNC/X11)
  readonly rootless: boolean; // can run without root/daemon privileges
}
