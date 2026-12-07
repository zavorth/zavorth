---
name: zavorth-forge
description: Native self-authoring skill that combines zavorth_forge, selfmod, system_config, knowledge_recall, and zavorth_self_repair so Zavorth can extend its own skills, plugins, and workspace architecture safely with atomic rollback.
---

# Zavorth Forge — Self-Authoring Workflow

Use this skill whenever the user asks Zavorth to create a new skill, build a workspace plugin, extend Desktop `PluginSlot` surfaces, or modify its own capabilities and configuration.

## Core Meta-Tools
1. `zavorth_forge` (`inspect`, `forge_skill`, `forge_plugin`, `rollback`, `history`) — inspects real workspace skills/plugins/slots and scaffolds real files on disk with automatic backup receipts.
2. `selfmod` (`read`, `preview`, `apply`, `rollback`) — previews and applies governed multi-file TypeScript/UI code changes.
3. `system_config` — adjusts runtime subsystem configuration under sensitivity gates.
4. `knowledge_recall` — retrieves prior architecture decisions and user preferences before authoring.
5. `zavorth_self_repair` — validates build/test health and repairs regressions after modifications.

## Execution Protocol
1. Run `zavorth_forge(action="inspect")` first to see existing skills, plugins, and available Desktop slots.
2. For reusable agent workflows, call `zavorth_forge(action="forge_skill", slug, description, instructions)`.
3. For modular extensions or Desktop slot widgets, call `zavorth_forge(action="forge_plugin", slug, description, slot)` and pair with `selfmod` for real code wiring.
4. Never fabricate or mock runtime capabilities. Verify every forged artifact on disk and keep rollback receipts ready (`zavorth_forge(action="rollback")`).
