# ADR-MODES-002 — ModeSpec declarativo, sem código arbitrário

## Status
Proposed (Fase 0 — congelado). Fonte: `docs/modes/PLAN.md` §23 ADR-002.

## Contexto
Usuários querem criar modos por linguagem natural (Fase 3). Se um modo
puder conter código, criação vira execução arbitrária de código — vetor de
escalada e prompt injection. O `plan` do CLI hoje depende da "disciplina do
prompt" para shell (gap mapeado em `docs/modes/INVENTORY.md` §A).

## Alternativas consideradas
1. Código TypeScript por modo (máxima expressividade, inseguro).
2. Modo só como prompt (o gap atual do plan mode).
3. **Spec declarativa (JSON/YAML) com capabilities existentes + `extends`.**
4. Plugin por modo (pesado, para casos avançados futuros).

## Decisão
`ModeSpec` é declarativo e versionado: capabilities, tools, contexto, teto,
handoff, prompt, evals. **Spec é dado — nunca executa.** Restrição de shell
vira policy do runtime, não texto de prompt. Código novo só via plugin.

## Consequências
**Positivas:** seguro, validável, portátil, versionável; autoria por LLM não
executa nada.
**Negativas:** menos expressivo que código livre; depende da riqueza do
catálogo de capabilities.

## Custo de reversão
Médio — o validador e o registry assumem declaratividade; reverter exigiria
repensar autoria e validação.

## Data
21/10/2026 — Fase 0.
