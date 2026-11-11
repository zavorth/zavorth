# ADR: One gateway wire protocol, consumed from source by every host

- Status: accepted
- Date: 2026-11-11
- Author: unification phase (branch `feature/unified-surfaces-core-ui`)

## Context

The desktop shipped its own WebSocket transport. It spoke JSON-RPC 2.0
(`{ jsonrpc: "2.0", method, params, id }`), it never sent a `connect`
handshake, and it never received a `hello-ok`. The only gateway server in the
repository speaks a different protocol: the first frame must be
`{ type: "req", method: "connect", params: ConnectParams }`, and the answer is
`{ type: "hello-ok", ... }`. A desktop that violates this is closed with
`1008 invalid-handshake` before a single method runs.

Two implementations of the same wire therefore existed. The desktop's one was
never exercised against a live gateway, so nobody noticed that the chat had
never worked: the desktop also sent `chat.send` with `text`/`model`/`effort`
fields, while the schema is a closed object that demands `message` and
`idempotencyKey`, and it sent `chat.abort` as a notification while the server
registers it as a request.

The cockpit owns the only correct implementation:
`GatewayProtocolClient` (socket state machine, handshake, request correlation,
reconnect backoff) plus `GatewayClient` (device identity, credential
selection, scopes). The plan (`PLANO-UNIFICACAO-SUPERFICIES.md` §2.2 and §5)
requires one transport for every host.

## Alternatives considered

1. **Move `gateway-client` and `gateway-protocol` to the root `packages/`
   now.** Rejected for this phase. 2 100+ files of the cockpit import the
   protocol package by relative path, so the move is mechanical but
   unbounded, and the cockpit type check exhausts a 2 GB heap on this machine
   and cannot verify the result. Promoting the package stays the target of the
   structure-unification phase; the alias below does not block it.
2. **Write a second, desktop-specific protocol client.** Rejected: that is the
   duplication this phase exists to remove, and a second implementation drifts
   exactly where the first one already drifted.
3. **Teach the gateway to accept JSON-RPC 2.0 on the same socket.** Rejected:
   it forks the protocol and gives the repository two dialects of one wire.
4. **Consume the shared implementation from source, through an alias.**
   Chosen.

## Decision

1. The gateway wire protocol has exactly one implementation. No host writes a
   second one. `GatewayProtocolClient` owns the socket, the handshake, the
   request correlation, the event stream and the reconnect policy.
2. The desktop consumes that implementation **as source**, resolved through a
   `paths` entry in the desktop's `tsconfig.electron.json` and through the
   same map in the desktop's bundler. This is the alias pattern ADR-022
   already accepted for `packages/zavorth-ui`; the desktop's Electron main is
   therefore bundled (esbuild) instead of emitted by `tsc`, because `tsc`'s
   `rootDir` cannot reach a sibling application's package.
3. The desktop owns only what is genuinely host-specific: the Node socket
   adapter over `ws`, the device identity, and the credentials.
4. The desktop speaks the canonical frames (`req` / `res` / `event`) and
   performs the mandatory `connect` handshake before any other request. The
   JSON-RPC 2.0 frames are removed from the desktop.
5. The port stays in `packages/zavorth-core`
   (`infrastructure/gateway`): two interfaces, no socket, no Node built-in.
   The desktop's adapter implements that port.

## Consequences

- Positive: one protocol, one handshake, one error contract, one reconnect
  policy. The desktop inherits the gateway's close/retry semantics instead of
  inventing its own.
- Positive: a protocol change lands in one place and every host sees it on the
  next build, with no version skew and no publish step.
- Negative: the desktop's build now depends on the cockpit's package layout.
  A change in that layout breaks the desktop build — and the desktop type
  check catches it immediately, because the shared source is compiled inside
  the desktop's own program.
- Negative: the desktop's Electron main is now a bundle. The bundler becomes
  part of the desktop's build contract and must stay in step with the
  TypeScript configuration.
- Negative: the package promotion to the root `packages/` is still owed. The
  alias does not perform it; it only makes it unnecessary for correctness.

## Cost of reversal

The desktop's dependency on the shared package is expressed in exactly two
places: the path map in `tsconfig.electron.json` and the alias map in the
bundler script. Promoting the package to the root later is a path change in
those two files plus the cockpit's own import rewrite. The desktop's own
transport code is unaffected by either move, because it only depends on the
protocol's public surface (`GatewayProtocolClient`, the frame guards and the
connect-parameter builder).
