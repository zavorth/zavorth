# ADR-026 — Quality gates (Phase 9)

**Status:** Accepted (Phase 9). **Branch:** `feat/personas-unified`.

## Decision

Phase 9 ships reproducible gates instead of prose: `scripts/check-personas-gates.mjs`
fails on hermes mentions in the personas destination set, filename collisions with
`hermes-bots/`, substantive line similarity ≥ 15%, or destination files without importers.
The archived report lives at `docs/quality/personas-gates-report.md` and the product
contract at `docs/product/personas.md`.

- **Hermes scan scope:** the personas destination set (19 files). Unrelated pre-existing
  hits (a factual third-party provider id, agent-control comments) are documented, not
  deleted — removing them would rewrite unrelated domains in a quality phase.
- **Similarity:** substantive lines only (React/JSX boilerplate excluded); max 11.8%.
- **Contracts:** `tests/domain/gateway/controlSocketPersonasDispatch.test.ts` covers
  happy paths, typed errors, and idempotent create over RPC.
- **i18n:** bundled catalogs plus on-demand AI synthesis for dynamic tags
  (`/api/v2/localization/strings`, `remote-catalog.ts` overlay). English is the source;
  unknown locales fall back to bundled copy on any fetch failure.
