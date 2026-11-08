// Owner-only bridge for the local browser's D-signed Discovery mailbox traffic.
import { isDeepStrictEqual } from "node:util";
import { ErrorCodes, errorShape } from "../../../packages/gateway-protocol/src/index.js";
import type { DeviceMailRequest } from "../../../packages/zavorth-id-protocol/src/index.js";
import {
  resolveZavorthIdClientChannel,
  resolveZavorthIdClientPeerKey,
} from "../zavorth-id/channel.js";
import { relayDeviceMail } from "../zavorth-id/device-mail-relay.js";
import type { ZavorthIdService } from "../zavorth-id/service.js";
import type { GatewayRequestHandlerOptions } from "./types.js";

/** Relays only current owners; rechecks access after I/O before disclosing a mailbox response. */
export async function handleZavorthIdDeviceMail(
  opts: GatewayRequestHandlerOptions,
  service: ZavorthIdService,
) {
  const deny = () =>
    opts.respond(
      false,
      undefined,
      errorShape(ErrorCodes.INVALID_REQUEST, "Only an active owner device can use device mail"),
    );
  const owner = await service.prepareOwnerClientCheck(
    resolveZavorthIdClientChannel(opts.client),
    resolveZavorthIdClientPeerKey(opts.client),
  );
  if (!owner()) {
    deny();
    return;
  }
  const request = opts.params;
  const link = await service.linkStatus();
  if (!owner() || !link.linked || !link.zavorthId) {
    deny();
    return;
  }
  if (request.operation === "context") {
    const binding = await service.ownerBinding();
    if (!owner()) {
      deny();
      return;
    }
    opts.respond(true, { link, binding });
    return;
  }
  const baseUrl = opts.context.getRuntimeConfig().gateway?.zavorthId?.discoveryUrl;
  if (!baseUrl) {
    deny();
    return;
  }
  // The caller and the exact certificate it signed with are still current.
  const stillAuthorized = async () => {
    if (!owner()) {
      return false;
    }
    const live = await service.linkStatus();
    return Boolean(
      owner() &&
      live.zavorthId === link.zavorthId &&
      live.ownerDevices?.some((device) => isDeepStrictEqual(device.cert, request.certificate)),
    );
  };
  try {
    const result = await relayDeviceMail({
      baseUrl,
      zavorthId: link.zavorthId,
      // SAFETY: relayDeviceMail validates the operation and every field before relaying.
      request: opts.params as DeviceMailRequest,
      activeCertificates: (link.ownerDevices ?? []).map((device) => device.cert),
      stillAuthorized,
      signal: opts.client?.connectionSignal,
    });
    // Recheck D as well as the transport: loopback stays privileged after its old D is revoked.
    if (!(await stillAuthorized()) || opts.client?.connectionSignal?.aborted) {
      deny();
      return;
    }
    opts.respond(true, result);
  } catch {
    opts.respond(
      false,
      undefined,
      errorShape(ErrorCodes.UNAVAILABLE, "Owner-device mail could not be delivered"),
    );
  }
}
