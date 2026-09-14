# Plano de Implementação Definitivo: Arquitetura 100% Agnóstica a Idioma, Living Agents, Polyglot Code Mode & Background Plane

Este plano estabelece a reformulação arquitetural definitiva dos quatro grandes subsistemas do Zavorth, estritamente alinhado às diretrizes do **`@clean-code`** (EN-First no código, Zero `any`, Inversão de Controle, Zero Vendor Lock-in, Proibição de Regex Frágil/Heurísticas de Idioma e Portão de Verificação Automatizada Contínua).

> [!IMPORTANT]
> **Esclarecimento Crucial de EN-First vs. Agnosticismo:**
> Identificadores no código (`once`, `session`, `always`, `defer`, `deny`, `tool`, `risk`, `pending`) **devem obrigatoriamente permanecer em inglês**, conforme a regra 3 do `@clean-code` (EN-First). Eles nunca serão substituídos por códigos numéricos.
> O princípio de **neutralidade de idioma** significa:
> 1. **Zero texto visível em arquivos de lógica:** Nenhuma string exibida ao usuário pode estar hardcoded em arquivos de domínio ou infraestrutura; todo texto provém de `t(key, params, locale)` ou `formatChannelApprovalString(key, params, locale)`.
> 2. **Zero decisão por palavras ou verbos:** Nenhuma comparação textual, palavra ou regex de idioma natural (`sim`, `yes`, `y`, `cancel`, `other`) em arquivos de lógica. Toda decisão de texto livre é semântica via `IApprovalClassifier` com limiar de confiança.
> 3. **Sem números mágicos:** Intervalos de opções numéricas são derivados estritamente do tamanho real do menu (`menu.numberedOptions.length`).
> 4. **Sem verbos prescritos em prompts/hints:** O texto de ajuda não induz nem prescreve palavras específicas (ex: "diga aprovar, negar"), encorajando o uso dos controles ou expressão livre com as próprias palavras.

---

## Estrutura das 4 Frentes de Implementação

```
src/
├── domain/
│   ├── surface/
│   │   ├── application/surface-projection/
│   │   │   ├── PendingSurfaceApprovalIndex.ts               [MODIFY: Frente 1]
│   │   │   └── interaction/
│   │   │       ├── parseSurfaceInteraction.ts               [MODIFY: Frente 1]
│   │   │       ├── SemanticApprovalClassifier.ts            [NEW: Frente 1]
│   │   │       └── OmniMentionRouter.ts                     [NEW: Frente 2]
│   │   └── presentation/shared-surface/
│   │       └── SharedSurfaceBotCommandPack.ts               [MODIFY: Frente 2]
│   └── execution/
│       └── infrastructure/
│           ├── ToolRuntimeCodeModeEngine.ts                 [MODIFY: Frente 3]
│           └── PolyglotSandboxAdapter.ts                    [NEW: Frente 3]
├── runtime/
│   └── agent/
│       ├── roster/
│       │   ├── PersonaContract.ts                           [MODIFY: Frente 2]
│       │   ├── LivingPersonaEntity.ts                       [NEW: Frente 2]
│       │   └── DynamicPersonaCompilerService.ts             [MODIFY: Frente 2]
│       ├── InterjectionQueue.ts                             [MODIFY: Frente 1]
│       └── tools/
│           └── SemanticCodeModePolicy.ts                    [NEW: Frente 3]
├── services/
│   ├── localization/
│   │   ├── localeContracts.ts                               [MODIFY: Frentes 1 & 2]
│   │   ├── channelApprovalStrings.ts                        [MODIFY: Frente 1]
│   │   └── catalogs/                                        [MODIFY: Frentes 1 & 2]
│   └── permission/
│       └── AgentPermissionApprovalPresentation.ts           [MODIFY: Frente 1]
└── orchestrator/
    ├── TaskManager.ts                                       [MODIFY: Frente 4]
    └── UniversalBackgroundTaskPlane.ts                      [NEW: Frente 4]
```

---

## Definições Formais de Interfaces Nucleares

Abaixo estão as assinaturas e tipos completos de todas as interfaces e contratos do sistema:

### 1. `IHashFunction`
```typescript
export interface IHashFunction {
  sha256(data: string): string;
}
```

### 2. `IApprovalClassifier` & `ClassifierPolicy`
```typescript
export type ApprovalIntent = 
  | 'approve' 
  | 'deny' 
  | 'defer' 
  | 'steering' 
  | 'needs_clarification';

export interface ClassifierPolicy {
  maxTokens: number;
  temperature: number;
  confidenceThreshold: number;
}

export interface ApprovalClassificationResult {
  intent: ApprovalIntent;
  confidence: number;
  steeringDirectives?: string[];
  rawInterpretation?: string;
}

export interface IApprovalClassifier {
  classify(
    input: { text: string; contextSummary?: string },
    policy?: Partial<ClassifierPolicy>,
  ): Promise<ApprovalClassificationResult>;
}
```

### 3. `IMemoryProvider`
```typescript
export interface IMemoryProvider {
  query(namespace: string, text: string, limit?: number): Promise<string[]>;
  store(namespace: string, entry: string, metadata?: Record<string, unknown>): Promise<void>;
  clear(namespace: string): Promise<void>;
}
```

### 4. `ISandboxRunner`, `SandboxExecutionPolicy` & `RunnerRegistry`
```typescript
export interface SandboxExecutionPolicy {
  timeoutMs: number;
  egressPolicy: 'deny-all' | 'allowlist' | 'inherited';
  allowedHosts?: string[];
}

export interface SandboxExecutionContext {
  workspaceId: string;
  env?: Record<string, string>;
  injectedGlobals?: Record<string, unknown>;
}

export interface SandboxExecutionResult {
  success: boolean;
  output?: unknown;
  error?: string;
  durationMs: number;
}

export interface ISandboxRunner {
  readonly languageId: string;
  execute(
    code: string,
    context: SandboxExecutionContext,
    policy: SandboxExecutionPolicy,
  ): Promise<SandboxExecutionResult>;
}

export class RunnerRegistry {
  private readonly runners = new Map<string, ISandboxRunner>();
  public registerRunner(runner: ISandboxRunner): void {
    this.runners.set(runner.languageId.toLowerCase(), runner);
  }
  public getRunner(languageId: string): ISandboxRunner | null {
    return this.runners.get(languageId.toLowerCase()) ?? null;
  }
}
```

### 5. `ICompletionNotifier` & `OriginMetadata`
```typescript
export interface OriginMetadata {
  channelId: string;
  targetId: string;
  actorId?: string | null;
  locale?: string | null;
  metadata?: Record<string, unknown>;
}

export interface BackgroundJobResult {
  jobId: string;
  success: boolean;
  data?: unknown;
  error?: string;
  durationMs: number;
}

export interface ICompletionNotifier {
  notifyCompletion(origin: OriginMetadata, result: BackgroundJobResult): Promise<void>;
}
```

---

## Detalhamento Completo dos 4 Componentes

---

### Componente 1: Sistema de Aprovação Neutro, Anti-TOCTOU e Decisão Semântica

#### 1. Mapeamento de Casing: `ApprovalIntent` ↔ `AgentPermissionChoice`
Padronização estrita em **lowercase** em toda a arquitetura para manter uniformidade com [`AgentPermissionContract.ts:11`](file:///c:/DEV%20WORKSPACE/Projetos/Zavorth/src/contracts/permission/AgentPermissionContract.ts#L11).

```typescript
export function mapApprovalIntentToChoice(
  intent: ApprovalIntent,
  preferredScope: 'once' | 'session' | 'always' = 'once',
): AgentPermissionChoice | null {
  switch (intent) {
    case 'approve': return preferredScope;
    case 'deny': return 'deny';
    case 'defer':
    case 'steering':
    case 'needs_clarification': return null;
  }
}
```

| `ApprovalIntent` (lower) | `AgentPermissionChoice` (lower) | Ação no Coordenador | Tratamento de Escopo |
| :--- | :--- | :--- | :--- |
| `'approve'` | `'once'`, `'session'` ou `'always'` | Concede `ApprovalLease` e executa | Explicitado pelo usuário ou default `'once'` |
| `'deny'` | `'deny'` | Cancela e executa fail-closed | Recibo de recusa imediata |
| `'defer'` | `null` | Altera status para `'deferred'` | Retido no índice até retorno ou TTL |
| `'steering'` | `null` | Cancela como `adjusted_by_user` | Enfileira no `InterjectionQueue` como envelope |
| `'needs_clarification'` | `null` | Mantém `'pending'` | Dispara `prompt.clarificationNeeded` localizado |

#### 2. Contrato `choices` com `defer` Separado
Em [`src/services/localization/localeContracts.ts:316`](file:///c:/DEV%20WORKSPACE/Projetos/Zavorth/src/services/localization/localeContracts.ts#L316):
```typescript
export interface ChannelApprovalChoicesTranslations {
  once: string;
  session: string;
  always: string;
  defer: string;
  deny: string;
  other: string;
  header: string;
  descriptions: {
    once: string;
    session: string;
    always: string;
    defer: string;
    deny: string;
    other: string;
  };
}
```

#### 3. Chaves e Contratos Formais de i18n (Sem verbos prescritos em hints)
* Em [`src/services/localization/localeContracts.ts:289-292`](file:///c:/DEV%20WORKSPACE/Projetos/Zavorth/src/services/localization/localeContracts.ts#L289-L292):
  Adicionar `clarificationNeeded: string;` em `ChannelApprovalPromptTranslations`.
* Em [`src/services/localization/channelApprovalStrings.ts:13-28`](file:///c:/DEV%20WORKSPACE/Projetos/Zavorth/src/services/localization/channelApprovalStrings.ts#L13-L28):
  Adicionar `'prompt.clarificationNeeded'` e `'choices.*'` a `ChannelApprovalMessageKey`.
* Em `catalogs/en.ts` e `catalogs/pt.ts`:
  * **Inglês (`catalogs/en.ts`):**
    ```typescript
    prompt: {
      entry: '{ordinal}[{risk}] {label} — ref {ref}',
      hint: 'Use the interactive controls, reply with the option number, or describe your decision in your own words.',
      clarificationNeeded: 'I could not determine your decision with certainty. Please select an option number or click one of the buttons.',
    },
    choices: {
      header: 'Choose how to handle this action:',
      once: 'Run once',
      session: 'This session',
      always: 'Always allow',
      defer: 'Defer / Pause',
      deny: 'Deny',
      other: 'Adjust / Custom',
      descriptions: {
        once: 'Allow this execution only',
        session: 'Remember for the current session',
        always: 'Remember permanently for this tool/pattern',
        defer: 'Pause execution without blocking or cancelling',
        deny: 'Block execution immediately',
        other: 'Provide steering directives or altered parameters',
      },
    },
    bot: {
      toneUpdated: 'Persona posture updated for {id}.',
      memoryInspected: 'Memory graph for {id}: {count} entries.',
      memoryCleared: 'Memory purged for {id}.',
      pipelineStarted: 'Pipeline engaged: {chain}.',
      invalidSyntax: 'Invalid syntax. Expected format: /bot pipeline <bot1> -> <bot2>',
      personaNotFound: 'Persona {id} not found in registry.',
    },
    ```
  * **Português (`catalogs/pt.ts`):**
    ```typescript
    prompt: {
      entry: '{ordinal}[{risk}] {label} — ref {ref}',
      hint: 'Use os botões interativos, responda com o número da opção ou descreva sua decisão com suas próprias palavras.',
      clarificationNeeded: 'Não foi possível determinar sua decisão com certeza. Por favor, selecione o número da opção ou clique em um dos botões.',
    },
    choices: {
      header: 'Escolha como tratar esta ação:',
      once: 'Permitir uma vez',
      session: 'Nesta sessão',
      always: 'Sempre permitir',
      defer: 'Adiar / Pausar',
      deny: 'Negar',
      other: 'Ajustar / Outro',
      descriptions: {
        once: 'Permite apenas esta execução pontual',
        session: 'Lembra a autorização durante toda a sessão atual',
        always: 'Lembra permanentemente para esta ferramenta/padrão',
        defer: 'Pausa a execução sem cancelar ou bloquear',
        deny: 'Bloqueia a execução imediatamente',
        other: 'Forneça instruções de ajuste ou parâmetros alternativos',
      },
    },
    bot: {
      toneUpdated: 'Postura da persona {id} atualizada.',
      memoryInspected: 'Grafo de memória de {id}: {count} entradas.',
      memoryCleared: 'Memória da persona {id} purgada.',
      pipelineStarted: 'Esteira engajada: {chain}.',
      invalidSyntax: 'Sintaxe inválida. Formato esperado: /bot pipeline <bot1> -> <bot2>',
      personaNotFound: 'Persona {id} não encontrada no registro.',
    },
    ```

#### 4. Anti-TOCTOU com Canonização Recursiva Real e `contractVersion`
Em [`src/domain/surface/application/surface-projection/PendingSurfaceApprovalIndex.ts`](file:///c:/DEV%20WORKSPACE/Projetos/Zavorth/src/domain/surface/application/surface-projection/PendingSurfaceApprovalIndex.ts):
```typescript
export const CANONICAL_OPERATION_PAYLOAD_VERSION = '2026-09-14.canonical-operation-v1' as const;

export interface CanonicalOperationPayload {
  contractVersion: typeof CANONICAL_OPERATION_PAYLOAD_VERSION;
  tool: string;
  args: Record<string, unknown>;
  risk: string;
  workspaceId: string;
}

export type SurfaceApprovalStatus = 
  | 'pending' 
  | 'awaiting_feedback' 
  | 'steering' 
  | 'deferred' 
  | 'resolved';

/**
 * Canonização recursiva real de estruturas de dados:
 * Ordena alfabeticamente todas as chaves de objetos em qualquer nível de profundidade,
 * preservando arrays e primitivos intactos para garantir estabilidade criptográfica.
 */
export function canonicalizeValue(val: unknown): unknown {
  if (val === null || typeof val !== 'object') return val;
  if (Array.isArray(val)) return val.map(canonicalizeValue);
  const sortedObj: Record<string, unknown> = {};
  for (const key of Object.keys(val as Record<string, unknown>).sort()) {
    sortedObj[key] = canonicalizeValue((val as Record<string, unknown>)[key]);
  }
  return sortedObj;
}

export function computeOperationHash(
  payload: CanonicalOperationPayload,
  hasher: IHashFunction,
): string {
  const canonicalJson = JSON.stringify(canonicalizeValue(payload));
  return hasher.sha256(canonicalJson);
}

export type PendingSurfaceApprovalEntry = {
  approvalId: string;
  surface: string;
  chatId: string;
  messageId: string;
  status: SurfaceApprovalStatus;
  idempotencyKey: string;
  operationHash: string;
  highRisk?: boolean;
  numberedOptions?: string[];
  createdAt: number;
  expiresAt: number;
};
```

#### 5. Centralização do Envelope de Steering
Em [`src/runtime/agent/InterjectionQueue.ts`](file:///c:/DEV%20WORKSPACE/Projetos/Zavorth/src/runtime/agent/InterjectionQueue.ts):
```typescript
export const STEERING_ENVELOPE_VERSION = '2026-09-14.steering-v1' as const;

export interface VersionedInterjectionEnvelope {
  version: typeof STEERING_ENVELOPE_VERSION;
  sourceApprovalId: string;
  sourceSurface: string;
  directives: string[];
  timestamp: string;
}

export function formatSteeringEnvelopeToMessage(
  envelope: VersionedInterjectionEnvelope,
): ChatMessage {
  const directives = envelope.directives.map((d) => `- ${d}`).join('\n');
  return {
    role: 'user',
    content: `<operator_steering_note version="${envelope.version}" source="${envelope.sourceSurface}" approval="${envelope.sourceApprovalId}">\n${directives}\n</operator_steering_note>`,
  };
}
```

---

### Componente 2: Living Persona Engine (`/bot`)

#### 1. Postura Neutra Validada com Zod e Reuso de `PersonaIsolationMode`
Em [`src/runtime/agent/roster/PersonaContract.ts`](file:///c:/DEV%20WORKSPACE/Projetos/Zavorth/src/runtime/agent/roster/PersonaContract.ts):
```typescript
import { z } from 'zod';

export const PersonaPostureSchema = z.record(
  z.string().min(1),
  z.number().min(0).max(1),
);

export type PersonaPosture = z.infer<typeof PersonaPostureSchema>;

export interface LivingPersonaContract {
  id: string;
  name: string;
  posture: PersonaPosture;
  compiledPosturePrompt?: string;
  memoryNamespace: string;
  isolationMode: PersonaIsolationMode; // Reúso estrito do tipo existente
  allowedTools: string[];
}
```

#### 2. Inversão de Controle na Memória e Entidade Viva
* Acoplamento via interface `IMemoryProvider` (Zero Vendor Lock-in).
* [`LivingPersonaEntity.ts`](file:///c:/DEV%20WORKSPACE/Projetos/Zavorth/src/runtime/agent/roster/LivingPersonaEntity.ts): gerencia a hidratação de contexto da persona e consultas persistentes.

#### 3. Roteador Omnichannel de Menções e Normalizador Único de Símbolos de Pipeline
Em [`src/domain/surface/application/surface-projection/interaction/OmniMentionRouter.ts`](file:///c:/DEV%20WORKSPACE/Projetos/Zavorth/src/domain/surface/application/surface-projection/interaction/OmniMentionRouter.ts):
```typescript
import { z } from 'zod';

/**
 * Normalizador único e centralizado de separadores de símbolo em esteiras de agentes.
 * Aceita setas ASCII (->), setas Unicode (→), travessões (—) e meias-riscas (–),
 * com ou sem espaçamento em volta.
 */
export const PIPELINE_SEPARATOR_NORMALIZER_REGEX = /\s*(?:->|→|—|–)\s*/g;

export function normalizePipelineSeparators(input: string): string {
  return input.replace(PIPELINE_SEPARATOR_NORMALIZER_REGEX, ' -> ');
}

export const PipelineGrammarSchema = z.object({
  chain: z.array(z.string().min(1)).min(2),
});

export function parsePipelineCommand(input: string, validPersonaIds?: Set<string>): string[] | null {
  const normalized = normalizePipelineSeparators(input);
  const parts = normalized.split(' -> ').map((p) => p.trim()).filter(Boolean);
  const parsed = PipelineGrammarSchema.safeParse({ chain: parts });
  if (!parsed.success) return null;
  // Se IDs válidos forem fornecidos, garante que todos os nós são personas reais (evita falso pipeline)
  if (validPersonaIds && !parsed.data.chain.every((id) => validPersonaIds.has(id))) {
    return null;
  }
  return parsed.data.chain;
}
```
* Subcomandos operacionais em [`SharedSurfaceBotCommandPack.ts`](file:///c:/DEV%20WORKSPACE/Projetos/Zavorth/src/domain/surface/presentation/shared-surface/SharedSurfaceBotCommandPack.ts) com respostas via `t('bot.*', params, locale)`.

---

### Componente 3: Universal Polyglot Dynamic Code Mode & Sandbox Seguro

#### 1. `Proxy` Reflexivo Dinâmico Sem `any`
Em [`src/domain/execution/infrastructure/ToolRuntimeCodeModeEngine.ts`](file:///c:/DEV%20WORKSPACE/Projetos/Zavorth/src/domain/execution/infrastructure/ToolRuntimeCodeModeEngine.ts):
```typescript
export interface ToolManifestEntry<TInput = unknown, TOutput = unknown> {
  name: string;
  description: string;
  schema: z.ZodType<TInput>;
  execute(args: TInput): Promise<TOutput>;
}

export function createGovernedToolProxy(
  registry: ToolRegistryPort,
  allowedTools: Set<string>,
  leaseGate: IApprovalLeaseGate,
): Record<string, (args: unknown) => Promise<unknown>> {
  return new Proxy({}, {
    get: (_, toolName: string) => {
      if (!allowedTools.has(toolName)) {
        throw new Error(`Tool '${toolName}' is not allowed for this persona`);
      }
      return async (args: unknown) => {
        const tool = registry.getTool(toolName);
        if (!tool) throw new Error(`Tool '${toolName}' not found`);
        const validatedArgs = tool.schema.parse(args);
        await leaseGate.assertLeaseValid(toolName, validatedArgs);
        return await tool.execute(validatedArgs);
      };
    },
  });
}
```

#### 2. Sandbox Poliglota Desacoplado ([`PolyglotSandboxAdapter.ts`](file:///c:/DEV%20WORKSPACE/Projetos/Zavorth/src/domain/execution/infrastructure/PolyglotSandboxAdapter.ts))
* Gestão via `ISandboxRunner` e `RunnerRegistry` para `NodeVmRunner` e `PythonSandboxRunner`.
* Políticas de timeout e rede (`egressPolicy`) governadas dinamicamente.

#### 3. Política Semântica de Ativação ([`SemanticCodeModePolicy.ts`](file:///c:/DEV%20WORKSPACE/Projetos/Zavorth/src/runtime/agent/tools/SemanticCodeModePolicy.ts))
Cálculo de balanço entre volume de operações, economia de roundtrips e latência para disparo em lote único.

---

### Componente 4: Universal Decoupled Background Task Plane

#### 1. Motor Universal de Background ([`UniversalBackgroundTaskPlane.ts`](file:///c:/DEV%20WORKSPACE/Projetos/Zavorth/src/orchestrator/UniversalBackgroundTaskPlane.ts))
* Desacoplamento assíncrono para operações de longa duração;
* Idempotência via `idempotencyKey`, cancelamento formal (`cancel`), retentativas (`retryPolicy`) e expiração.

#### 2. Notificação Desacoplada e [`TaskManager.ts`](file:///c:/DEV%20WORKSPACE/Projetos/Zavorth/src/orchestrator/TaskManager.ts)
* Entrega de conclusão através de `ICompletionNotifier` consumindo metadados neutros `OriginMetadata`.

---

## Plano de Verificação Automatizada

1. `tests/unit/surface/linguistic-hygiene.test.ts` (Auditoria de ausência de strings de UI fora de `catalogs/`)
2. `tests/unit/surface/semantic-classifier-threshold.test.ts` (Fallback de confiança sem regex)
3. `tests/unit/surface/anti-toctou.test.ts` (Canonização recursiva real, hash versionado e falha de replay)
4. `tests/unit/surface/multi-pending-approvals.test.ts` (N pendências com `idempotencyKey`)
5. `tests/unit/roster/living-persona-engine.test.ts` (Postura Zod, memória e normalização de esteira `->`, `→`, `—`, `–` com/sem espaços)
6. `tests/unit/execution/code-mode-proxy.test.ts` (Proxy sem `any`, validação Zod e allowlist)
7. `tests/unit/execution/polyglot-sandbox.test.ts` (Runners dinâmicos e políticas de egress)
8. `tests/unit/orchestrator/background-task-plane.test.ts` (Idempotência, cancelamento e notificador)
9. `npm run runtime:check` (Zero erros TypeScript, zero `any`, `NODE_OPTIONS` configurável)

---

## Critérios de Aceite e Ressalvas para a Revisão de Código

Abaixo estão 3 ressalvas técnicas específicas que devem ser estritamente cobradas e verificadas durante a revisão da implementação:

1. **Prevenção de Falso Pipeline com Travessões (`—` / `–`):**
   - Como `PIPELINE_SEPARATOR_NORMALIZER_REGEX` aceita travessões (`—` e `–`), o método `parsePipelineCommand` deve validar se cada segmento resultante corresponde a um identificador de persona existente no registro (ou se veio do comando explícito `/bot pipeline`).
   - Se os segmentos não forem IDs de persona válidos, o texto não pode ser acidentalmente interpretado como um pipeline, preservando conversas normais que usem travessão como pontuação.

2. **Compatibilidade de Assinatura do `z.record()`:**
   - Confirmar a compatibilidade da chamada `z.record(z.string(), z.number())` com a versão exata do Zod instalada no repositório.
   - A suíte de testes `tests/unit/roster/living-persona-engine.test.ts` deve validar a instanciação e o parsing do schema para assegurar que não haja divergência de assinatura.

3. **Allowlist de Código no Teste de Higiene Linguística (`linguistic-hygiene.test.ts`):**
   - Mensagens técnicas de exceção em inglês (ex: `throw new Error('Tool not found')`, `throw new TypeError(...)`) e logs de debug internos (`logger.debug(...)`) representam código de engenharia válido e mandatório pelo padrão EN-First.
   - O teste deve conter uma allowlist clara para ignorar essas mensagens técnicas de erro interno, reprovando estritamente strings e mensagens de interface/usuário que estejam fora de `catalogs/` ou sem uso de `t()`.
