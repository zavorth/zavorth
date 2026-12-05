# Zavorth Desktop — Plano de Produto, Confiança e Arquitetura

> Data: 2026-12-03
> Base comparativa: `docs/analysis/hermes-vs-zavorth-2026-12-03.md`
> Escopo: `apps/zavorth-desktop` + `packages/zavorth-ui` + contratos do gateway que o novo desktop consome.
> Fora de escopo: migração cockpit/legacy → novo desktop (time responsável), alterações no cockpit congelado, cópia do Hermes.

---

## 0. Resumo executivo

A direção certa não é "ter mais features que o Hermes". É ser o **desktop de agente mais confiável, simples e bonito** — e usar a amplitude que o Zavorth já tem como motor, não como vitrine.

Três invariantes guiam tudo:

1. **Verdade:** nenhum dado simulado em produção. Todo valor exibido é real, cacheado com idade, ou explicitamente indisponível.
2. **Simplicidade:** chat-first por padrão; botões para o óbvio; configurações só quando inevitável. "Simple" é o modo padrão; "Advanced" é opção.
3. **Beleza com intenção:** movimento para explicar estado, não para decorar; personalização sem quebrar o design system.

O risco mais urgente **não é falta de feature**: é **dado falso em pontos de decisão**. O seletor de modelos prova isso — ele mostra Claude, GPT, Gemini e Ollama como se estivessem prontos, com latência e status fabricados, mesmo sem credencial. Para um usuário não técnico, isso é indistinguível de verdade. O primeiro sprint precisa ser de **verdade**, não de recursos.

---

## 1. Premissas e decisões

- **Novo desktop = `apps/zavorth-desktop` + `packages/zavorth-ui`.** Legacy e cockpit estão congelados; não recebem novas features nem "consertos" deste plano.
- **Migração cockpit/legacy → novo desktop é de outro time.** Este plano não interfere nela; assume que o novo desktop terá um contrato de gateway estável e, onde ele ainda não existir, mostra "indisponível" em vez de simular.
- **Composer fica fixo.** Sem flutuar, sem peel-out, sem dock. O composer pode ficar mais expressivo (voz, morph send/stop/steer, drafts, fila), mas a posição é parte da decisão de produto.
- **Design system é o `@zavorth/ui`.** Nada de copiar a linguagem visual do Hermes. Tokens, primitives, motion e temas existentes são a base.
- **Zero mocks em produção.** Catálogo estático é permitido se rotulado como catálogo; fallback silencioso, telemetria fabricada e "demo data" no workspace real são proibidos.
- **DDD/clean code de forma pragmática.** Bounded contexts, anti-corruption layer, estados explícitos e contratos tipados — sem cerimônia que atrase entrega.
- **Temas via skill/tool.** O usuário descreve o tema; a IA propõe tokens; um validador determinístico garante contraste e acessibilidade; o usuário aprova.

---

## 2. O que "completo, bonito e simples" significa

"Completo" não é contagem de telas. É **jornada ponta a ponta com dado real**. As 10 jornadas que definem o produto:

| # | Jornada | Critério de sucesso |
|---|---|---|
| 1 | Primeira mensagem | Instalar → conectar modelo → conversar em < 3 min, sem documentação |
| 2 | Conectar um modelo/provider | Detectar, testar, escolher default, entender custo/limite em linguagem simples |
| 3 | Conectar um canal | Telegram/Discord/WhatsApp com pairing guiado e status real |
| 4 | Criar um bot | Nome, propósito, avatar, canal; testar antes de publicar |
| 5 | Agendar uma tarefa | "Todo dia às 9h, me mande o resumo" → confirmação e recibo |
| 6 | Aprovar uma ação sensível | Entender o quê/por quê/escopo; allow once/always/deny; recibo |
| 7 | Recuperar de erro | O que aconteceu, o que fazer, um clique para corrigir |
| 8 | Mudar aparência | Tema, accent, densidade, fonte, movimento; preview e undo |
| 9 | Importar um arquivo | Arrastar/colar; entender o que foi indexado e onde |
| 10 | Pedir ajuda | Chat responde com base no estado real; botão de suporte |

"Bonito" = coerência, hierarquia, respiro, micro-interações e temas que parecem feitos para o usuário. "Simples" = uma ação primária por tela, linguagem humana, progressive disclosure e ausência de jargão de desenvolvedor no modo padrão.

---

## 3. Comparação profunda com o Hermes (abordagem, não feature count)

| Dimensão | Hermes | Zavorth hoje | Direção Zavorth |
|---|---|---|---|
| Filosofia | Ferramenta de poder, assumindo usuário técnico | Produto amplo, mas ainda exposto | **Desktop de agente para pessoa comum** |
| Superfícies | Muitas, densas, com controles avançados | 11 superfícies + 7 janelas | Manter as superfícies; simplificar a porta de entrada |
| Composer | Flutuante, voice fan, path refs, cockpit | Fixo, two-line, rico | **Fixo e expressivo**; sem flutuar |
| Dados | Gateway maduro, mas com fallbacks | Catálogos estáticos tratados como estado vivo | **Truth layer + provenance** |
| Movimento | `motion` para layout + 48 keyframes | 48 keyframes, sem orquestração de layout | **Motion com intenção**, usando `spring.ts`/`curves.ts` |
| Temas | 13 presets + import VSCode + user themes | 22 skins | **Theme Studio via skill/tool** + import/export |
| i18n | 9 locales | 37 locales, RTL só no onboarding | **RTL global** e catálogo completo |
| Integrações de SO | Tray, updater, deep link, single instance | Ausentes | **Fechar o ciclo de produto** |
| Backend | Maduro em operação, complexo | Amplo, com wiring/placeholders | **Profundidade sobre amplitude**; verdade primeiro |
| Ecossistema | 2.847 plugins de catálogo | 95 plugins in-tree, 29 canais | Fazer o que existe funcionar de verdade |

**O que copiar do Hermes (seletivamente):** tray/updater/deep link/single instance; disciplina de métricas reais; setup de provider; conversa por voz; editor/diff no chat (P2); atalhos de teclado no modo Advanced.

**O que não copiar:** composer flutuante; densidade de ferramenta de dev; 5 bibliotecas de ícones; catálogo de plugins como vitrine; múltiplos gateways; jargão.

**O que fazer melhor:** verdade/provenance; chat-first para não técnico; 37 locales com RTL real; Theme Studio; recibos e undo; governança; movimento calmo; onboarding de 3 passos.

**Insight central:** o Hermes vence em **profundidade operacional**. O Zavorth não deve tentar vencer nisso. Deve vencer em **confiança e simplicidade** — e usar a governança/recibos que já tem como prova de que o agente não está inventando.

---

## 4. O problema da verdade (P0)

### 4.1 Evidência concreta: o seletor de modelos

O seletor não está apenas "com dados de exemplo": ele **fabrica estado vivo** a partir de um catálogo estático.

- `apps/zavorth-desktop/src/core/providers/ProvidersBus.ts:10-11` importa `REGISTRY` e `PROVIDER_MODELS` de `src/ai-gateway/open-sse/config/*` — o renderer lê config do backend diretamente. Isso é uma violação de fronteira e a origem do problema.
- `ProvidersBus.ts:42` define `CANONICAL_PROVIDER_MODELS` com listas hardcoded (Claude, GPT, Gemini, Ollama…).
- `ProvidersBus.ts:358-429` (`buildInitialCanonicalProviders`) cria **todos** os providers do `REGISTRY` com `enabled` herdado (verdadeiro na maioria), `status: 'ready'`, `latencyMs: 140` e `ttftMs: 220` (ou 24/35 para Ollama) — números não medidos.
- `ProvidersBus.ts:519-539` (`$allAvailableModels`) inclui todo provider `enabled`, **sem checar credencial ou health**.
- `ProvidersBus.ts:542-562` (`initProviders`) semeia esse catálogo falso antes do `syncProvidersFromHarness()`; se o sync falha ou demora, o falso permanece.
- `ModelSelectorModal.tsx:40-124` define `CATALOG_MODELS`; `:158` usa `dynamicModels.length > 0 ? dynamicModels : CATALOG_MODELS`; `:187` só esconde modelos `-default` de providers sem credencial — os modelos com nome real (Claude, GPT, etc.) continuam **selecionáveis**.
- `tokenomicsStore.ts:110-116` tem preços e janelas de contexto hardcoded, apresentados como se fossem atuais.
- `ZavorthBuiltinCatalog.ts:156` inclui `demo-skill` no catálogo embutido.
- Backend: secrets placeholder (`ExternalAgentSecretRefResolverBoundary.ts:177,260,274,432`), pagamentos mockados (`fednow-client.ts:332`, `openbanking-client.ts:224`, `upi-client.ts:241`), capabilities draft não executáveis (`NodeHostCapabilityService.ts:248`), 8 tools com `not implemented`, ledger de runtime com 15.437 linhas de fixtures.

### 4.2 Por que isso é perigoso

Para um usuário não técnico, a tela é a verdade. Ele não sabe distinguir catálogo de estado vivo. As consequências:

- escolher um modelo "pronto" que não tem credencial → erro incompreensível ou custo inesperado;
- ver saldo de pagamento fictício → decisão financeira errada;
- ver "ready" e latência baixa → confiança falsa em um provider offline;
- ver segredo "resolvido" que é placeholder → vazamento ou ação sem efeito;
- ver ferramenta na lista que retorna "not implemented" → frustração e perda de confiança.

O efeito composto é pior: **cada nova superfície copia o padrão**. Se o seletor mente, o usuário passa a desconfiar de tudo — inclusive do que é real.

### 4.3 O contrato de verdade

Todo valor exibido deve carregar proveniência. Proposta de contrato no domínio:

```ts
type Truth<T> =
  | { state: 'live'; value: T; fetchedAt: string }
  | { state: 'cached'; value: T; fetchedAt: string; stale: boolean }
  | { state: 'needs-setup'; reason: string; action: string }
  | { state: 'unavailable'; reason: string; retry?: () => void }
  | { state: 'error'; message: string; retry?: () => void };
```

Regras:

- Nenhum `value ?? fallback` em produção. O fallback é um estado explícito, não um valor.
- DTOs do gateway carregam `source` (`gateway` | `cache` | `user` | `catalog`), `fetchedAt`, `stale` e `reason` quando aplicável.
- Um componente `<TruthValue>` renderiza `live`, `cached`, `needs-setup`, `unavailable` e `error` de forma consistente.
- **Catálogo ≠ disponível.** Catálogo é navegável e rotulado ("não conectado"); só entra na lista selecionável o que está `connected && credentialed && healthy`.
- Telemetria (`latencyMs`, `ttftMs`, `status`) só aparece se foi medida; caso contrário, "—" ou "desconhecido".
- Preços são "referência" com `asOf`, ou vêm do provider; nunca um número solto.

### 4.4 Política zero-mock

Categorias e tratamento:

| Categoria | Exemplo | Permitido? |
|---|---|---|
| Catálogo estático | lista de providers/modelos/plugins conhecidos | Sim, se rotulado como catálogo e não selecionável |
| Fallback silencioso | catálogo assume o lugar do estado vivo | **Não** |
| Telemetria fabricada | `status: 'ready'`, latência fixa | **Não** |
| Demo/test data | fixtures em testes, perfil de preview | Sim, isolado e com banner |
| Placeholder de implementação | segredo/pagamento/capability fake | **Não** em produção; bloquear com "indisponível" |
| Conteúdo ilustrativo | onboarding/marketing | Sim, se claramente "exemplo" |

Gates:

- lint/scan de `mock|fixture|demo|fake|placeholder` em caminhos de produção, com allowlist explícita para testes/preview;
- testes de contrato que falham se o seletor renderizar modelo sem credencial;
- testes de UI para os cinco estados de `Truth`;
- E2E de falha de provider, gateway offline e primeiro uso sem credencial;
- revisão de UX: "nenhum valor falso sem rótulo".

### 4.5 Primeiro sprint de verdade (concreto)

1. Criar o adapter de providers no novo desktop (gateway → DTO → domínio), removendo imports de `src/ai-gateway/*` no renderer.
2. Remover `CATALOG_MODELS` como fallback do seletor; criar estado vazio com CTA "Conectar um modelo".
3. Separar `$catalogModels` (navegável, não selecionável) de `$availableModels` (`connected && credentialed && healthy`).
4. Remover `status: 'ready'`, `latencyMs` e `ttftMs` fabricados; adicionar `lastProbeAt` e `unknown` até medir.
5. Implementar `<TruthValue>` e a máquina de estados de provider (`unconfigured → configuring → connected → degraded → error`).
6. Testes: nenhum modelo sem credencial é selecionável; estado vazio; erro de sync; provider que cai depois de conectado.
7. Auditar `tokenomicsStore` (preço de referência com `asOf` ou remover), `demo-skill` (remover/isolamento) e outros catálogos estáticos.
8. Corrigir os placeholders de backend (secrets/pagamentos/capabilities) e limpar o estado de runtime.

**Aceite:** nenhum modelo falso selecionável; nenhum saldo/segredo/status fabricado; todo estado indisponível é explícito e acionável.

---

## 5. Produto simples e chat-first

### 5.1 Princípios

1. Se precisa de manual, não está pronto.
2. Chat é a porta principal; botões são atalhos; configurações são a última opção.
3. Uma ação primária por tela; o resto em "mais" ou no chat.
4. Progressive disclosure: Simple por padrão; Advanced sob demanda.
5. Linguagem humana: "Conectar seu AI", não "configurar provider endpoint".
6. Empty/loading/error/unavailable são telas de primeira classe.
7. Toda ação sensível tem prévia, aprovação e recibo; undo quando possível.
8. O agente só diz "feito" quando há recibo. Sem recibo, é proposta.

### 5.2 Arquitetura de informação

- **Home = conversa.** Sugestões contextuais: "Conecte um modelo", "Resuma este arquivo", "Crie um bot", "Agende um resumo".
- **Sidebar:** sessões, bots, projetos. Marketplace, configurações e superfícies raras vão para "Mais" ou command palette.
- **Right rail contextual:** fechado por padrão; abre quando o conteúdo pede (arquivo, browser, terminal, fontes).
- **Settings:** 6 grupos, busca primeiro, cada linha com uma frase de consequência.
- **Simple vs Advanced:** Simple esconde IDs de modelo, JSON, portas, paths, nomes de tools e logs. Advanced revela para quem quer.

### 5.3 Onboarding de 3 passos

1. **Conectar seu AI:** detectar Ollama/LM Studio; oferecer nuvem; testar conexão; explicar o que muda se pular.
2. **Como quer ser chamado:** nome, tom, avatar (opcional).
3. **Primeira missão:** 3 sugestões; "ou só diga oi".

Sem gateway, porta, perfil ou provider endpoint. Tudo detectável é detectado. "Você pode mudar depois."

### 5.4 Settings: de 29 para 6 grupos

| Grupo | O que entra |
|---|---|
| Geral | idioma, iniciar com o sistema, updates, tray, notificações |
| Aparência | tema, accent, densidade, fonte, raio, movimento, fundo |
| Modelos & Providers | conectar, default, fallback, custo/uso, saúde |
| Conexões | canais, MCP, integrações, webhooks, dispositivos |
| Privacidade & Segurança | permissões, aprovações, cofre, retenção, auditoria |
| Avançado | modo desenvolvedor, gateway, logs, experimental, reset |

Cada linha: título, uma frase do que faz, valor atual, link "por quê?". Sem JSON cru no modo Simple.

### 5.5 Permissões e aprovações em linguagem simples

Cartão de decisão com:

- **O quê:** "Ler os arquivos desta pasta".
- **Por quê:** "Para resumir os documentos que você pediu".
- **Escopo:** "Somente esta pasta; expira em 1 hora".
- **Ações:** "Permitir uma vez", "Permitir sempre", "Negar".
- **Recibo:** o que foi acessado/alterado; undo quando possível.

Nada de `filesystem.read`, `policy.broker` ou JSON de política no modo Simple.

### 5.6 Cobertura chat-first

Toda capacidade tem dois caminhos para a mesma use case:

| Tarefa | Caminho por chat | Caminho por botão |
|---|---|---|
| Conectar modelo | "Conecte meu OpenAI" | Card "Conectar AI" |
| Conectar canal | "Conecte o Telegram" | Card "Canais" |
| Criar bot | "Crie um bot que resume e-mails" | "Novo bot" |
| Agendar | "Todo dia às 9h, resuma as notícias" | "Agendar" |
| Aprovar | "Pode fazer" | Cartão de aprovação |
| Tema | "Tema calmo de chuva em Tóquio" | Theme Studio |
| Importar | "Leia este PDF" | Arrastar/soltar |
| Ajuda | "Por que falhou?" | "Ajuda" contextual |

Implementação: um **registro de use cases** (ID, intenção de chat, entrada de UI, permissão, renderer de resultado, recibo). UI e chat chamam o mesmo caso de uso; não há duas implementações.

### 5.7 Métricas de simplicidade

- tempo até a primeira mensagem real;
- % das 10 jornadas concluídas sem abrir Settings;
- nº de visitas a Settings por sessão;
- tempo de recuperação de erro;
- taxa de sucesso de conexão de provider/canal;
- pesquisa de confiança: "Eu sei quando o Zavorth está mostrando dado real".

---

## 6. Beleza, movimento e personalização

### 6.1 Sistema de movimento

Três camadas, com tokens existentes:

| Camada | Duração | Uso |
|---|---|---|
| Micro | 80–140 ms | hover, press, toggle, copiar, selecionar |
| Layout | 180–260 ms | sidebar, rail, painéis, listas, tabs, fila |
| Superfície | 240–320 ms | modais, command palette, transições de tema |

Regras:

- usar `curves.ts`, `spring.ts`, `haptics.ts` e `motion.css`; não criar um segundo sistema;
- animar `transform`/`opacity`; evitar layout thrash e `will-change` permanente;
- `prefers-reduced-motion` e `data-zv-motion` respeitados em todos os componentes;
- movimento comunica estado: abrir/fechar, reordenar, enviar, receber, aprovar, falhar;
- orçamento: 60 fps em hardware médio; nenhuma animação bloqueia input.

### 6.2 Animações de layout prioritárias

- colapso/expansão da sidebar e do rail;
- abertura/fechamento de painéis e do right rail;
- reordenação de listas (FLIP) e fila do composer;
- indicador de tab e de seção de settings;
- entrada/saída de modais e command palette;
- transição entre superfícies;
- atualização de tema (crossfade curto).

### 6.3 Micro-interações (composer fixo)

- press/hover de botões e chips;
- morph send → stop → steer (sem flutuar);
- chips de anexo entrando/saindo;
- nível de voz e onda do microfone;
- caret de streaming e progresso de tool;
- copiar com feedback;
- drag/drop com zona de drop;
- decisão de aprovação com confirmação;
- restauração de draft com aviso.

### 6.4 Theme Studio via skill/tool

Fluxo:

1. usuário descreve: "tema calmo de chuva em Tóquio, escuro, com accent verde-água";
2. skill/tool `theme.generate` propõe **tokens** (fundo, superfície, texto, accent, semânticos, raio, fonte, movimento);
3. validador determinístico checa contraste WCAG AA, daltonismo e legibilidade;
4. preview ao vivo em uma conversa de exemplo;
5. usuário aplica, ajusta ou salva;
6. export/import de tema; temas de usuário na galeria.

Guardrails: só tokens (sem CSS arbitrário), validação obrigatória, undo, fallback acessível. A IA propõe; o código valida; o usuário decide.

### 6.5 Personalização

- tema, accent, densidade (confortável/compacto), fonte, raio, nível de movimento;
- arte de fundo/avatar, tom do bot, apelido;
- temas de usuário e packs compartilháveis;
- tudo com preview e reset.

### 6.6 Acessibilidade e performance

- foco visível, teclado, leitor de tela, contraste, alvos de toque;
- RTL real em 3 locales (ar, he, fa) + testes por superfície;
- matriz de teste: 2 densidades × 2 temas × reduced motion × 3 RTL;
- performance: 60 fps, sem jank em listas longas, lazy loading de superfícies.

---

## 7. Arquitetura: DDD e clean code no novo desktop

### 7.1 Fronteiras

```
presentation  →  application  →  domain
                      ↑
               infrastructure (gateway/Electron)
```

- `presentation` não importa `src/ai-gateway/*`, `src/domain/*` ou config do backend.
- `application` orquestra use cases e estados; `domain` tem contratos/regras; `infrastructure` implementa gateway/Electron.
- Um **anti-corruption layer** mapeia DTOs do gateway para modelos do desktop. Nada de `REGISTRY`/`PROVIDER_MODELS` no renderer.

### 7.2 Exemplo: providers

- `domain/providers`: `Provider`, `Model`, `ProviderHealth`, `Truth<ProviderStatus>`.
- `application/providers`: `listProviders`, `connectProvider`, `testProvider`, `selectModel`.
- `infrastructure/providers`: `GatewayProviderAdapter` (chama o contrato real), `CatalogProviderAdapter` (catálogo, somente leitura).
- `presentation`: `ProviderPicker`, `ModelPicker`, `TruthValue`.
- O catálogo nunca vira "disponível" por fallback; é uma seção separada, rotulada.

### 7.3 Estados explícitos

- máquina de estados para async: `idle | loading | ready | empty | needs-setup | unavailable | error`.
- `Result<T, E>` para ações; `Truth<T>` para valores.
- sem `any`; validação runtime na borda; erros tipados.

### 7.4 Contratos e validação

- usar `@zavorth/gateway-protocol` para schemas/validators;
- contrato do novo desktop é único e estável; cockpit/legacy congelados não são dependência;
- se o contrato faltar, a UI mostra `unavailable` com retry — nunca simula.

### 7.5 Testes

- unidade de domínio;
- contrato do adapter de gateway;
- UI dos cinco estados de `Truth`;
- E2E das 10 jornadas;
- visual regression, a11y, RTL, performance;
- gate zero-mock no CI.

### 7.6 Migração e legado

- legacy/cockpit congelados: nenhum código novo lá;
- strangler pattern: o novo desktop cresce ao redor do contrato; o antigo é desligado quando a paridade é comprovada;
- feature flags para rotas antigas; telemetria de uso para saber o que pode morrer;
- sem duplicar composers/paletas/settings no novo desktop.

### 7.7 O que não fazer

- não copiar o composer flutuante do Hermes;
- não investir em cockpit/legacy;
- não adicionar features antes do Truth Sprint;
- não expor JSON/logs/portas/paths no modo Simple;
- não usar animação para esconder lentidão;
- não criar um segundo design system;
- não permitir demo data no workspace real.

---

## 8. Roadmap por fases

### Fase 0 — Truth Sprint (P0)

**Escopo:** seletor de modelos/providers, contrato de verdade, gate zero-mock, placeholders de backend.
**Aceite:** nenhum modelo sem credencial selecionável; nenhum status/latência/saldo/segredo fabricado; estados indisponíveis explícitos; testes verdes.
**Dependência:** contrato de providers do gateway (ou adapter interino que falha fechado).

**Status em 2026-12-03 (implementado):**

- `ProviderContracts.ts` separa intenção (`enabled`), credencial (`credentialState`) e saúde medida (`status`, `latencyMs`, `ttftMs`). `ProviderStatus` não tem mais `ready`.
- `ProviderCatalog.ts` é catálogo estático local, sem importar `src/ai-gateway/*`, sem `enabled`, sem status e sem latência.
- `ProvidersBus.ts` só expõe em `$availableModels` o provider com `enabled && status === 'connected'`; `$catalogModels` é referência não selecionável. Saúde persistida é descartada no reload; o gateway é configuração, nunca conectividade; probe com falha limpa latência/TTFT em vez de gravar 999 ms.
- `CATALOG_MODELS` e o fallback foram removidos do seletor; o empty state com CTA permanece.
- `Truth<T>` + `<TruthValue>` vivem em `@zavorth/ui` (live/cached/needs-setup/unavailable/error) e são exportados pelo pacote.
- Testes: 9 casos de verdade de providers + 8 casos de vault; 7 casos de `TruthValue`.
- Gate `npm run truth:check` (`scripts/check-truth-contract.mjs`) roda antes do Vitest e bloqueia import de backend, catálogo de fallback, latência literal, status `ready`, `demo-skill`, saldo fabricado e import de mocks.
- `demo-skill` removido do catálogo embutido; a tabela de preços do `tokenomicsStore` foi rotulada como referência estática e o custo exibido usa `≈`, sem fingir cotação ao vivo. Custo sem evidência de preço agora é `null` (não zero): `calculateTokenCostUsd` devolve `null` para modelo desconhecido, o total da sessão fica `null` se qualquer turno não tiver preço, e a UI só mostra o custo quando ele é numérico; modelo local conhecido continua `0` (grátis de verdade).
- Testes: 9 casos de verdade de providers + 8 casos de vault; 7 casos de `TruthValue`; 7 casos de verdade de custo (`tokenomics-truth.test.ts`).
- Placeholders de secrets/pagamentos/capabilities permanecem explicitamente adiados para a Fase 4.
- **Verificação em 2026-12-03:** `tsc` do desktop verde; gate zero-mock limpo em 389 arquivos; 31 testes de verdade (9 providers + 8 vault + 7 `TruthValue` + 7 custo); `@zavorth/ui` 440/440; desktop 643/645 — as 2 falhas restantes estão em `settings-composer-localization.test.tsx` e pertencem à lane concorrente de composer/effort (o teste ainda espera as chaves `effort.popover.*` e os ids antigos, e não semeia provider conectado para o seletor de modelos).

### Fase 1 — Fundação de produto (P0)

**Escopo:** tray, auto-updater, deep link `zavorth://`, single instance; RTL global; componentes de empty/loading/error/unavailable; onboarding de 3 passos; Settings em 6 grupos.
**Aceite:** instalar → conectar modelo → primeira mensagem em < 3 min; RTL em 3 locales; nenhum JSON cru no Simple.

### Fase 2 — Chat-first (P1)

**Escopo:** home-conversa com sugestões; use cases unificados chat/botão; permissões em linguagem simples; Simple/Advanced.
**Aceite:** 80% das 10 jornadas sem abrir Settings; toda ação sensível com prévia/recibo/undo.

### Fase 3 — Beleza, movimento e temas (P1)

**Escopo:** camadas de movimento; animações de layout; micro-interações; Theme Studio via skill/tool; personalização.
**Aceite:** 60 fps; reduced motion; WCAG AA; criar tema em < 2 min.

### Fase 4 — Backend truth/hardening (P0/P1, paralelo)

**Escopo:** `agent/src` (voice agent) compilando ou desacoplado; contrato único do novo desktop; secrets/pagamentos/capabilities reais ou bloqueados; MCP/capabilities/sidecars ligados ou marcados; 8 tools com status; runtime limpo.
**Aceite:** zero placeholder em caminho de produção; toda tool tem status (`stable/beta/unavailable`); runtime sem fixtures.

### Fase 5 — Verificação e rollout (P1)

**Escopo:** E2E de verdade, visual regression, a11y, RTL, performance, canary, docs.
**Aceite:** gates verdes; nenhum bug P0 de confiança; telemetria de confiança e suporte.

---

## 9. Primeiros 10 passos concretos

1. Criar `Truth<T>` + `<TruthValue>` no `@zavorth/ui`.
2. Criar `GatewayProviderAdapter` e remover imports de `src/ai-gateway/*` do desktop.
3. Separar catálogo de disponível no `ProvidersBus`; remover telemetria fabricada.
4. Remover `CATALOG_MODELS` do seletor; implementar empty state + CTA.
5. Adicionar testes de "nenhum modelo sem credencial é selecionável".
6. Adicionar gate zero-mock no CI (com allowlist de testes/preview).
7. Auditar `tokenomicsStore`, `demo-skill` e outros catálogos estáticos.
8. Corrigir placeholders de secrets/pagamentos/capabilities no backend.
9. Adicionar provider RTL global no shell.
10. Especificar Settings em 6 grupos + onboarding de 3 passos.

---

## 10. Riscos e não-objetivos

**Riscos:**

- escopo crescer antes da verdade ser resolvida;
- dado falso voltar por novos catálogos/fallbacks;
- movimento prejudicar performance/acessibilidade;
- acoplamento à migração cockpit/legacy;
- DDD virar cerimônia;
- Theme Studio gerar temas inacessíveis;
- "simples" virar "esconde tudo" e prejudicar descoberta.

**Mitigações:** Truth Sprint primeiro; gate de CI; orçamento de movimento; contrato único; DDD pragmático; validador de tema; sugestões contextuais + command palette.

**Não-objetivos:** composer flutuante; copiar o Hermes; investir em cockpit/legacy; paridade de catálogo de plugins; defaults de desenvolvedor; demo data no workspace real.

---

## 11. Resumo em linguagem simples

O Zavorth já tem muita coisa boa. O que falta não é "mais tela": é **confiança** e **simplicidade**.

- **Primeiro, parar de mostrar coisa falsa.** O seletor de modelos mostra modelos que não estão conectados, com status e velocidade inventados. Isso precisa ser corrigido antes de qualquer feature nova. A regra: ou é real, ou está claramente "não conectado/indisponível".
- **Depois, deixar o app fácil para quem não é técnico.** Conversa como porta principal, botões para o óbvio, configurações só quando necessário. Nada de JSON, porta, path ou nome de ferramenta no modo simples.
- **Depois, deixar bonito e vivo.** Animações de layout, micro-interações e temas criados por skill/tool — mantendo o design system e **sem** composer flutuante.
- **Por fim, endurecer o backend que o novo desktop usa.** Corrigir o `agent/src`, remover placeholders de segredo/pagamento, ligar MCP/capabilities e limpar o estado de runtime.

A ordem é: **verdade → simplicidade → beleza → profundidade**. O resto é consequência.
