# ADR-MODES-001 — Separar Mode de SecurityTier

## Status
Proposed (Fase 0 — congelado). Fonte: `docs/modes/PLAN.md` §23 ADR-001.

## Contexto
O mesmo nome "modo" é usado para comportamento (agents do CLI) e para
permissão (`OperationalMode`). `core/build` (modo) e `OperationalMode.BUILD`
(permissão) colidem. Telegram altera permissão global como se fosse troca de
modo. Isso permite que uma troca de comportamento seja confundida com
elevação de privilégio.

## Alternativas consideradas
1. Um mega-modo que carrega comportamento + permissão (status quo ampliado).
2. Modo só de prompt, permissão implícita.
3. Modo só de permissão, sem persona.
4. **Separar comportamento (Mode) de permissão (SecurityTier) e compor via
   `ModePolicyComposer`.**

## Decisão
Separar `Mode` de `SecurityTier`. A fórmula do modo efetivo é interseção
(menor privilégio vence): `ModeSpec ∩ UserAuthority ∩ WorkspacePolicy ∩
SandboxPolicy ∩ ApprovalPolicy`. `OperationalMode.BUILD` migra para
`SecurityTier.execute`.

## Consequências
**Positivas:** impede escalada por troca de modo; permite modos custom sem
risco; clareza conceitual; auditoria precisa.
**Negativas:** mais um conceito para o usuário; exige UX que esconda a
separação (usuário vê "modo", nunca "tier").

## Custo de reversão
Médio — a separação vive em contratos distintos; reverter exigiria fundir
composer + spec e reescrever a auditoria.

## Data
21/10/2026 — Fase 0 do sistema unificado de modos.
