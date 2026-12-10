# ADR-055 — Payment rails execute real protocols, gated by configuration

- Status: Accepted
- Date: 2026-12-10
- Authors: OpenCode (Muse Ember), operator-approved scope

## Context

Two payment stacks simulated settlement while reporting live success: the
ecosystem plugin clients (Open Banking, FedNow, UPI) fabricated tokens,
balances and health, and the governance connectors (CoDi, FedNow, OpenBanking,
Pix, SEPA Instant, Stripe, UPI, Web3) labelled locally generated receipts as
`executed` in live mode. Zero network calls existed in either stack.

## Alternatives considered

1. Keep simulation but relabel it paper everywhere.
   Rejected: the operator explicitly wants credential-ready real rails.
2. Add a single aggregator SDK/vendor dependency per rail.
   Rejected: vendor lock-in per rail, new supply-chain surface, and several
   rails (FedNow, CoDi/SPEI, UPI/NPCI) have no public aggregator API — they
   are participant-only by regulation.
3. Implement each rail's wire protocol directly on a shared transport
   (mTLS agent, JSON/XML/form POST with timeout and typed rail errors),
   fail-closed without configuration. Chosen.

## Decision

- One shared transport: `connectors/shared/rail-transport.ts` (ecosystem
  stack); governance connectors either reuse it or implement the same
  contract per file where layering requires.
- Hand-rolled protocol bodies with `node:crypto` only: OAuth2
  client-credentials + consent/payment initiation (Open Banking), ISO 20022
  pacs.008/pacs.004/pacs.028 with pacs.002 parsing (FedNow, SEPA SCT Inst),
  HMAC-signed PSP-gateway HTTP (UPI), Pix cobrança OAuth+REST, Stripe REST,
  signed JSON-RPC EVM transactions (Web3, pure Keccak-256 + secp256k1).
- No rail executes without its configured credentials/endpoint; missing
  configuration raises the existing typed `ConnectorNotConfiguredError`
  (ecosystem) or returns a failed/rejected result with an explicit error
  (governance). Paper mode remains explicitly paper and is never relabelled.
- Public result shapes of both stacks are preserved; only the provenance of
  IDs/receipts changes (rail-issued instead of locally fabricated).

## Consequences

Positive: adding credentials (bank-issued mTLS certs, participant IDs, PSP
keys, wallet keys) is the only remaining step to go live per rail; wire
behavior is testable against loopback servers.

Negative: participant-only rails (FedNow, CoDi, UPI/NPCI switch) cannot be
live-verified without participant credentials, which no code change can
supply; bank-specific FAPI request signing (Open Banking) remains a
per-bank configuration concern layered above the transport-authenticated
consent/payment calls.

## Reversal cost

Low-medium: the transport and protocol builders are isolated modules; a
rail can be swapped for a vendor SDK behind the same client classes without
touching callers.
