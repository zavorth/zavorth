# Operational Guidelines: analyze-all-contracts-contracts

## Execution Protocol
1. Validate environment readiness and configuration keys.
2. Follow sequential step order as documented in SKILL.md.
3. Log diagnostic events when unexpected state arises.

## Safety & Security Invariants
- Never expose unredacted secrets or private tokens in execution output.
- Ensure all filesystem operations operate strictly within designated target roots.
