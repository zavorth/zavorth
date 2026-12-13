---
name: analyze-all-contracts-contracts
description: "Autonomous procedural skill learned from trajectory to execute: Analyze all contracts in ./contracts, identify expired contracts (before 2026-12-01), and write ./output/expired_contracts.json with { expir"
version: 1.0.0
category: filesystem
triggers:
  - analyze all contracts contracts
tools:
  - list_directory
  - read_file
  - workspace.read
  - workspace.list
author: ZavorthSkillLearningEngine
createdAt: "2026-12-13T09:07:18.055Z"
---

# analyze-all-contracts-contracts

## Overview
Autonomous procedural skill learned from trajectory to execute: Analyze all contracts in ./contracts, identify expired contracts (before 2026-12-01), and write ./output/expired_contracts.json with { expir

## Category
`filesystem`

## Required Tools
- `list_directory`
- `read_file`
- `workspace.read`
- `workspace.list`

## Procedural Execution Steps
1. Identify objective: Analyze all contracts in ./contracts, identify expired contracts (before 2026-12-01), and write ./output/expired_contracts.json with { expiredIds, totalValue }.
2. Execute tool 'list_directory' to process necessary state.
3. Execute tool 'read_file' to process necessary state.
4. Execute tool 'workspace.read' to process necessary state.
5. Execute tool 'workspace.list' to process necessary state.

## Error Recovery & Resilience
- If tool execution fails, verify input arguments and retry with corrected boundaries.
- Inspect error logs and consult references for standard fallback policies.

## Best Practices
- Ensure all external inputs are scrubbed of credentials before processing.
- Maintain atomic state transformations and verify intermediate results.
