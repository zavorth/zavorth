# ADR-MODES-009 — Contrato de superfície obrigatório

## Status
Proposed (Fase 0 — congelado). Fonte: `docs/modes/PLAN.md` §23 ADR-009.

## Contexto
Desktop, CLI, web, Telegram e API divergem em listagem, troca, exibição e
auditoria de modo (padrão Telegram mapeado em `docs/modes/INVENTORY.md` §C:
handler próprio, binding direto no `ModeManager`, tipos locais duplicados).

## Alternativas consideradas
1. Lógica por superfície (status quo — divergência estrutural).
2. **Contrato comum (`ModeSurfaceAdapter`) + testes de conformance.**
3. Iframe único (limita superfícies nativas).

## Decisão
Toda superfície implementa `ModeSurfaceAdapter`:
`listModes`, `getState`, `requestSwitch`, `approve`, `subscribe` — usando os
DTOs `ModeView`, `ModeState`, `ModeCommand`, `ModeEvent`. Superfície **não
pode**: manter estado local de modo, ter lista/permissão/auditoria próprias,
alterar permissão diretamente ou trocar modo fora do `ModeSwitchService`.
Conformance obrigatória para superfícies novas: listar igual, troca refletida
em todas, aprovação pendente visível, rejeição/timeout não trocam,
reconexão sincroniza via `getState`.

**Telegram especificamente:** `/mode` continua existindo como atalho de UX,
mas vira `ModeCommand` no serviço central — o binding direto
(`BotGatewayControllerBootstrap:420`) é extinto na Etapa 3 do rollout.

## Consequências
**Positivas:** consistência total; nova superfícia nasce rápida e correta.
**Negativas:** trabalho inicial por superfície; testes de contrato a manter.

## Custo de reversão
Médio — contratos e conformance seriam desfeitos junto com o registry.

## Data
21/10/2026 — Fase 0.
