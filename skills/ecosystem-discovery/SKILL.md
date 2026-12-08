---
name: Ecosystem Discovery
description: Agnostically search, inspect, verify, and safely absorb external skills, MCP servers, and plugins from any open web source without vendor lock-in.
---

# Ecosystem Discovery (Agnostic Capability Intake)

## Purpose
When the operator asks to find, compare, or install a new **skill**, **MCP server**, **plugin**, or **tool** from the internet, use an **open, source-agnostic search and verification workflow**. Never hardcode or lock Zavorth to a single marketplace or vendor.

## Discovery Strategy (Open & Agnostic)
1. **Understand the Operator's Intent**: Clarify what capability is needed (e.g., database integration, browser automation, PDF processing, cloud deployment, domain-specific workflow) and whether it fits best as a `SKILL.md`, an MCP server (`stdio` or `streamable-http`), or a native Zavorth plugin.
2. **Search Openly Across the Web**:
   - Use web search and repository search to find official, actively maintained implementations first (official vendor repositories, GitHub, npm, PyPI, official MCP documentation).
   - Optional community directories can also be checked as starting points when relevant (for example: public GitHub skill/MCP repositories, npm packages, or open directories such as `skills.sh`, `clawhub.ai`, `lobehub`), without ever treating any single directory as exclusive or authoritative.
3. **Evaluate Before Installing (Mandatory Safety Gate)**:
   - Prefer official or widely audited repositories with clear licenses and minimal permissions.
   - Always pass external URLs through Zavorth's SSRF-protected intake pipeline (`SkillWebScraper` / `/api/marketplace/ingest`) and evaluate commands/manifests through `McpSecurityGuard` before writing anything to `config/mcp-servers.json` or `data/skills/`.
   - Never inject plaintext secrets into manifests or files; store all tokens and keys inside the encrypted local Vault (`${env:KEY}`).
4. **Native Adaptation & Explicit Approval**:
   - Present a concise summary to the operator: source URL, capability kind (`skill`, `mcp`, `plugin`), transport/requirements, and risk assessment (`low`, `medium`, `high`, `blocked`).
   - Only persist or activate after explicit operator confirmation.
   - When absorbing an external skill or workflow, translate and normalize it cleanly into Zavorth's native `SKILL.md` or plugin structure.
