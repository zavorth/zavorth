---
name: mod-authoring
description: Turn operator requests into governed mods and extensions of any kind (runtime hooks and rules, Prism visual templates, MCP servers, plugins, tool and skill toggles) through the central self-config path.
license: Zavorth-Internal
---

# Mod Authoring

Use this skill when the operator asks Zavorth to gain a new behavior, a new visual piece, a new connection, or a new toggle: "quero que quando sair mensagem no Telegram haja um prefixo de auditoria", "cria uma peça de tela de faixa de status", "conecta um servidor MCP", "desabilita a ferramenta X". Every one of these is a governed change to the extension system, and every one goes through the same central path.

## The Central Path

- All changes are proposed through the `system_config` tool against the extensions subsystem. No direct file edits, no side doors, no per-request scripts.
- Every proposal passes the unified approval harness: preview, policy check, operator approval when required, execution, receipt.
- The operator can always ask what a mod will do before approving; if that answer cannot be produced plainly, the proposal is not ready.
- Retire (`enabled: false`) instead of deleting, so intent stays reviewable.

## What Can Be Authored

| Kind | Action | What it declares |
| --- | --- | --- |
| Runtime mod | `create_mod` | id, name, description, hooks, optional rules, optional handler code, optional visual templates |
| Visual template | inside a mod | `prismTemplates`: field contract, template body, surface metadata, optional motion |
| MCP server | `register_mcp` | server id, command, arguments |
| Bundled plugin | `enable_plugin` / `disable_plugin` | plugin id |
| Tool or skill | `disable_tool` / `disable_skill` / `enable_*` | target id |
| Mod lifecycle | `enable_mod` / `disable_mod` / `update_mod` / `delete_mod` | mod id or full record |

A mod is the general unit: hooks and rules change runtime behavior, `prismTemplates` add visual pieces, and both live under one governed owner.

## Conversational Procedure

1. Understand the request in the operator's own words. If the kind is ambiguous, ask one focused question before proposing anything.
2. Pick the smallest kind that satisfies the request. A rule beats a handler; a hookless template beats a hooked mod.
3. Draft the declaration with the checklist below.
4. Propose it through `system_config` with a plain-language summary of what changes and what cannot change.
5. Report the receipt. After approval, verify the effect: the mod appears in the extension list, the template appears in the catalog menu, the toggle took effect.
6. If verification fails, surface it. Never claim a change took effect because the tool returned success.

## Declaration Checklist

- Mod id: stable, lowercase, no dots (the catalog namespaces it as `mod.<id>.<template>` automatically).
- Hooks: at least one canonical hook for behavior mods; normalize aliases (`on_tool_call` and friends resolve to canonical events).
- Rules: declarative transform or veto with a condition; prefer rules over handler code.
- Handler code: only when no rule covers it; it runs inside the governed sandbox and is reviewed like any other code.
- Templates: few fields, repeated shapes over one-off markup, escaping left to the factory, text degradation is automatic.
- Motion: name a token from the motion vocabulary or leave it unset; never hand-write animation code.
- Names and descriptions are written for the operator who will read the receipt, not for the engine.

## Failure and Degradation

- An invalid declaration is refused with its reasons. Show the reasons, fix the declaration, propose again. Never retry blindly.
- A refused declaration never blocks the rest of the mod or the runtime.
- If the change needs a capability the runtime does not have (a hook that does not exist, a provider that is not connected), say so plainly and stop.

## Anti-Regression

- Read the current extension state before proposing, so the proposal is a diff against reality and not a guess.
- After applying, verify the effect through the same state.
- Every change carries a receipt; the receipt is the proof, not the tool's success string.

## What This Skill Does Not Do

- It never bypasses the approval gate, even for small changes.
- It never edits code outside the governed path, even when the operator asks for a quick fix.
- It never invents a second provider, a second catalog, or a parallel runtime. Mods extend the systems that already exist.
