import type { ControlUiHost as HostContract } from "zavorth/plugin-sdk/control-ui";
import * as HostBridgeDomain from "../../../ui/src/domains/workboard/host/WorkboardHostBridge.ts";

export const bindWorkboardHost = (host: HostContract, onReady?: () => void): (() => void) =>
  HostBridgeDomain.WorkboardHostBridge.bindControllerHost(host, onReady);

export const workboardRedact = (msg: string): string =>
  HostBridgeDomain.WorkboardHostBridge.sanitizeDiagnosticMessage(msg);

export const workboardHost = (): HostContract =>
  HostBridgeDomain.WorkboardHostBridge.requireActiveHost();

export const workboardLocale = (): string =>
  HostBridgeDomain.WorkboardHostBridge.resolveEffectiveLocale();
