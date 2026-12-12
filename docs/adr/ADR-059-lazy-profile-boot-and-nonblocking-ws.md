# ADR-059: Non-Blocking WebSocket Ready & Shell-First Runtime Hydration

- **Date:** 2026-12-12
- **Status:** Accepted
- **Author:** Zavorth Architecture Team

## Context & Problem
Live WebSocket probes on port `3000` measured `22.6s` before `ready` and `39.7s` before `hydrate`, causing desktop clients and RPC callers (`ping`, `agents.list`, `session.create`) to stall or time out during initial connection. The root cause was `activateGatewayControlSession` synchronously awaiting `captureBaseline`, full hydrated `buildRuntime` (`buildHydratedSnapshot`), and `buildGatewayControlHydrateEvent` before sending `ready` or subscribing to realtime events.

## Alternatives Considered
1. **Increase client WS timeouts (`45s+`)**: Masks the symptom and degrades perceived responsiveness compared to DSH/Hermes.
2. **Immediate `ready` + Realtime Subscription + Asynchronous Hydration (Chosen)**: Emit `ready` immediately using the deterministic `controlPlane` descriptor, attach `subscribeRealtime` synchronously, use `hydrated: false` (`buildShellSnapshot`) for the initial `runtime` frame, and stream `runtime`, `hydrate`, and `resource` frames asynchronously without blocking the event loop.

## Decision
Update `src/domain/gateway/zavorth-gateway-control-socket/controlSocketSession.ts` and `src/domain/surface/presentation/web-app/WebAppRouteDepsFactoryService.ts` so `activateGatewayControlSession` emits `ready` immediately and hydrates in the background.

## Consequences
- **Positive:** `ready` latency drops from ~22s to sub-second; RPCs (`ping`, `agents.list`) can be dispatched immediately on connect.
- **Negative:** Clients must handle `runtime` and `hydrate` arriving shortly after `ready` (already supported by `GatewayInit.ts` / `ws-transport.ts`).

## Reversal Cost
Low (<15 minutes): restore the sequential `await` order in `controlSocketSession.ts` and remove `hydrated: false` in `WebAppRouteDepsFactoryService.ts`.
