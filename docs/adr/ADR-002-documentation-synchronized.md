# ADR-002: Documentação de usuário final sincronizada com o código

## Título
Documentação de usuário final (`docs/deploy.md`, `docs/providers.md`, `README.md`) gerada e mantida sincronizada com o código-fonte via `npm run docs:generate`.

## Contexto e problema
O Zavorth já tinha `docs/install.md` e `docs/quickstart.md`, mas faltavam:
- Um guia de instalação do binário standalone (Fase 1: instalador NSIS / ZIP portável).
- Uma referência de provedores de IA na raiz (`docs/providers.md`).
- Garantia de que a tabela de provedores não fique desatualizada em relação ao código (`UniversalProviderCatalog.ts`).

Sem geração automática, a tabela de provedores inevitavelmente diverge do catálogo de código, gerando informação incorreta para o usuário.

## Alternativas consideradas (mínimo 2)

| Alternativa | Prós | Contras |
|-------------|------|---------|
| **A. Docs manuais (escrever e atualizar à mão)** | Simples de começar. | Inevitavelmente diverge do código; manutenção contínua propensa a erro. |
| **B. Docs gerados a partir do código (`docs:generate`)** | Sempre sincronizado com `UniversalProviderCatalog.ts`; `--check` detecta drift em CI. | Requer manter o script de geração; o texto introdutório é escrito à mão (aceitável). |
| **C. Sem docs de provedor (apenas catálogo técnico)** | Zero manutenção. | Usuário final não consegue configurar provedores sem abrir o código. |

## Decisão tomada
**Alternativa B**: gerar `docs/providers.md` a partir de `UniversalProviderCatalog.ts` via `generate-living-docs.ts`, com target `--check` para CI detectar drift. `docs/deploy.md` e `README.md` são escritos à mão (conteúdo narrativo, não derivado de código) e revisados manualmente a cada release.

## Consequências

### Positivas
- `docs/providers.md` nunca diverge do catálogo de provedores no código.
- `npm run docs:check` falha em CI se alguém adicionar um provedor no código sem regerar os docs.
- Usuário final tem tabela sempre atualizada de provedores, env vars e status de runtime.

### Negativas
- Mais um script de build para manter (`generate-living-docs.ts`).
- O texto introdutório dos docs não é gerado (precisa de revisão manual ocasional).

## Custo de reversão
Baixo. Basta remover o target `docs/providers.md` do `generate-living-docs.ts` e voltar a manter o arquivo à mão.

## Data e autor
2026-11-11 — Agente de implementação (OpenCode)

## Perguntas de Desafio (respondidas)

1. **Problema real:** usuário precisa saber quais provedores configurar e como. Sim, é necessário para adoção.
2. **Não aceitei sem questionar:** verifiquei que já existia `generate-living-docs.ts` gerando `catalog-reference.md`; estendi para `providers.md` em vez de criar novo script.
3. **Complexidade necessária:** não é prematura — docs sincronizados evitam informação incorreta em produção.
4. **Caso leve:** usuário roda `zavorth setup`, vê a tabela em `docs/providers.md`, configura uma chave. ✅
5. **Caso médio:** usuário troca de provedor via `zavorth setup --provider X`, consulta a tabela para ver a env var. Em uso.
6. **Caso extremo:** 100+ provedores no catálogo — a tabela gera automaticamente, não quebra.
7. **Carga 10x/100x:** não se aplica (docs estáticos).
8. **Componente crítico indisponível:** se o script de geração falhar, `--check` detecta em CI e impede release com docs desatualizados.
9. **Entrada malformada:** não se aplica (não há entrada do usuário nos docs gerados).
10. **Concorrência:** `docs:generate` é idempotente (reescreve o mesmo conteúdo).

## Princípios das skills aplicados

- **@arquiteto:** ADR registrado; decisão de tecnologia (docs gerados vs manuais) com custo de reversão; simples por fora (tabela limpa para o usuário), complexo por dentro (sincronização automática com código).
- **@clean-code:** código em inglês, sem dead code, single responsibility (uma função por tipo de doc).
- **@codigo-limpo:** nomes descritivos (`generateProvidersUserDoc`), funções curtas, DRY (reutiliza `UNIVERSAL_PROVIDER_CATALOG` já existente).
- **@ub-mode:** primeiro fez funcionar (gerou o `providers.md`), depois fez certo (adicionou `--check` para CI), pratica (log de ações, ADR documentado).

## Pre-Completion Gate

- [x] Todas as Perguntas de Desafio Obrigatórias respondidas por escrito
- [x] ADR criado para a escolha (docs sincronizados)
- [x] Arquitetura permite trocar de coração (gerado vs manual)
- [x] O que aparece para o usuário é simples (tabela limpa)
- [x] Não há fallbacks rígidos nem código preguiçoso
- [x] Explicação final em linguagem simples, sem omitir limitações
- [x] Plano quebrado em marcos atômicos e testáveis (`docs:generate`, `docs:check`)
