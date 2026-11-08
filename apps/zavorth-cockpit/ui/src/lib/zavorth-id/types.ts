// Response shapes of the Zavorth ID Gateway methods (zavorthId.*) the Control UI reads.
import type { SignedStatement } from "../../../../packages/zavorth-id-protocol/src/index.ts";
import type { ZavorthIdLinkPreparation } from "./link.ts";

export type ZavorthIdPublication =
  | { state: "published"; ownerAccountId: string | null; snapshotSeq: number }
  | { state: "needs_enrollment_code" }
  | { state: "failed"; code: string; message: string; retryable?: boolean; retryAt?: number };

/** The parts of `zavorthId.status` the account menu needs. */
export type ZavorthIdStatusResult = {
  status: {
    state: "off" | "unconfigured" | "on" | "failed";
    /** The tunnel child while on; `relayOnline` once its outbound relay connection is up. */
    tunnel?: { state: string; relayOnline?: boolean };
  };
  /** The same public summary for every client; owner data is in `zavorthId.people`. */
  link: {
    linked: boolean;
    zavorthId?: string;
    hostname?: string;
    rootPub?: string;
  };
  /** How this browser reaches the Gateway: only `local_operator` may link or sign in. */
  channel: "local_operator" | "tunnel" | null;
  /** Whether `zavorthId.people` answers this client (loopback operator or an owner device). */
  owner?: boolean;
  /** Active owner devices, returned only to an owner. */
  ownerDeviceCount?: number;
  /** Identity verified by the Gateway for this connection. */
  connection?: ZavorthIdConnection;
  services: {
    issuerUrl: string | null;
    discoveryUrl: string | null;
    loaderDomain: string | null;
    /** The Control UI's sign-in client; absent means sign-in is not configured. */
    clientId?: string | null;
  };
};

/**
 * Who this connection is (`zavorthId.status` connection): the direct-loopback
 * operator, over the tunnel an owner device or a member, or none of these.
 */
type ZavorthIdConnection =
  | { kind: "local"; accountEmail?: string | null; accountName?: string | null }
  | { kind: "none" }
  | {
      kind: "owner";
      deviceLabel: string | null;
      ownerAccountId: string | null;
      accountEmail?: string | null;
      accountName?: string | null;
    }
  | {
      kind: "member";
      role: "operator" | "viewer";
      accountId: string;
      email: string | null;
      displayName: string | null;
      invitedBy?: { name: string | null; email: string | null } | null;
    };

/** Owner-only link state (`zavorthId.people` result `link`). */
export type ZavorthIdPeopleLink = ZavorthIdStatusResult["link"] & {
  seq?: number;
  /** Active owner devices only; removed and expired ones are not listed. */
  ownerDevices?: ZavorthIdOwnerDevice[];
};

/** An active owner device as `zavorthId.people` lists it. */
export type ZavorthIdOwnerDevice = {
  devicePub: string;
  /** Fingerprint of the device key D. */
  deviceFp: string;
  label: string;
  peerKeys: string[];
  /** Who approved it: "root" (the recovery kit) or the approving device's fingerprint. */
  approvedBy: string;
  /** When the zavorth last admitted it (or added it), unix seconds. */
  lastSeen: number;
  /** Its OwnerDeviceCert: public and signed. */
  cert: SignedStatement<"OwnerDeviceCert">;
};

/** The signed-in Zavorth ID account the Control UI holds (`zavorthId.authority` account_complete). */
export type ZavorthIdSignedIn = {
  sub: string;
  email: string | null;
  name: string | null;
  /** ID token expiry, seconds since the epoch. */
  exp: number;
  idToken: string;
};

export type { ZavorthIdLinkPreparation };
