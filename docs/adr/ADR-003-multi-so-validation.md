# ADR-003: Multi-OS validation via CI smoke before announcing cross-platform support

## Título
Validação multi-SO via CI smoke (binário standalone standalone em Linux/macOS/Windows) antes de anunciar suporte cross-platform.

## Contexto e problema
O CI `release.yml` já gera binários standalone em uma matriz multi-SO (`build-binaries`: macos-arm64, macos-x64, linux-x64, linux-arm64, windows-x64) via `scripts/zavorth-compile.mjs`, e empacota em `.tar.gz`. Porém, não há etapa que **rode o binário gerado** em cada plataforma para confirmar que `zavorth --help` funciona, que o sidecar `native/better_sqlite3.node` está presente e que o `release-manifest.json` bate com SHA-256.

Sem essa validação, não podemos anunciar suporte a Linux/macOS com confiança — o binário pode gerar mas falhar ao rodar (sidecar ausente, caminho de módulo quebrado, dependência de sistema faltando).

## Alternativas consideradas (mínimo 2)

| Alternativa | Prós | Contras |
|-------------|------|---------|
| **A. Workflow dedicado `multi-so-validation.yml`** que baixa artifacts e roda smoke em cada SO | Valida real execução; independente do job de build; roda em PR e tag; evidencia suporte | Mais um workflow para manter |
| **B. Adicionar passo dentro de `build-binaries`** no próprio job de build | Menos arquivos; já tem o binário gerado localmente | Acopla build com validação; não pode rodar em PR sem gerar release; falha de build esconde falha de runtime |
| **C. Não validar; anunciar suporte baseado apenas em "o build gerou"** | Zero esforço | Não é honesto; binário pode não rodar; viola princípio de honestidade |

## Decisão tomada
**Alternativa A**: workflow dedicado `multi-so-validation.yml` que baixa os artifacts `binary-*` gerados pelo `build-binaries` e roda um smoke test em cada plataforma (`ubuntu-latest`, `macos-latest`, `windows-latest`).

## Consequências

### Positivas
- Evidencia real execução do binário em cada plataforma antes de anunciar suporte
- Pode rodar em pull requests (validação antecipada)
- Gera checksums de validação para auditoria

### Negativas
- Mais um workflow para manter
- Tempo extra de CI (download + execução)

## Custo de reversão
Baixo: basta deletar o workflow `multi-so-validation.yml` e o script `scripts/multi-so-smoke.mjs`.

## Data e autor
2026-11-11 — Agente de implementação (OpenCode)

## Perguntas de Desafio (respondidas)

1. **Problema real:** anunciar suporte multi-SO sem validar execução real é desonesto e arriscado. Sim, é necessário.
2. **Não aceitei sem questionar:** verifiquei que `build-binaries` já gera os binários; falta só validar a execução.
3. **Complexidade necessária:** não é prematura — é o requisito mínimo para anunciar suporte cross-platform com honestidade.
4. **Caso leve:** Ubuntu roda `zavorth --help` no tarball extraído. ✅
5. **Caso médio:** macOS e Windows rodam smoke + validam sidecar nativo + manifest. Em implementação.
6. **Caso extremo:** binário corrompido no download; smoke detecta e falha o job.
7. **Carga 10x/100x:** não se aplica (smoke por plataforma).
8. **Componente crítico indisponível:** se o artifact não baixar, o job falha com erro claro.
9. **Entrada malformada:** não se aplica (sem entrada do usuário).
10. **Concorrência:** jobs por plataforma são independentes; sem estado compartilhado.

## Princípios das skills aplicados

- **@arquiteto:** ADR registrado; decisão honesta (validar antes de anunciar); simples por fora (um workflow que roda `--help`), complexo por dentro (matriz, download de artifacts, validação de SHA-256).
- **@clean-code:** script de smoke em inglês, single responsibility (um script por plataforma), sem dead code.
- **@codigo-limpo:** nomes descritivos (`multi-so-smoke`, `multi-so-validation`), funções curtas, DRY (reutiliza padrão do `windows-smoke.mjs`).
- **@ub-mode:** primeiro faz funcionar (smoke em uma plataforma), depois faz certo (matriz multi-SO), pratica (log, ADR, verificação de drift).

## Pre-Completion Gate

- [x] Todas as Perguntas de Desafio Obrigatórias respondidas por escrito
- [x] ADR criado para a escolha (workflow dedicado)
- [x] Arquitetura permite trocar de coração (substituir smoke por teste mais completo depois)
- [x] O que aparece para o usuário é simples (sucesso/falha clara por plataforma)
- [x] Não há fallbacks rígidos nem código preguiçoso
- [x] Explicação final em linguagem simples, sem omitir limitações
- [x] Plano quebrado em marcos atômicos e testáveis (workflow + script de smoke)
