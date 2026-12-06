import type { AvatarShapeId } from '../bots/avatarIdentity';
import type { BotPermissionMode, BotReasoningEffort, BotSummary } from '../sidebar/types';

export type ReadyAgentCategory = 'all' | 'productivity' | 'engineering' | 'research';

export interface ReadyAgentTemplate {
  readonly id: string;
  readonly category: Exclude<ReadyAgentCategory, 'all'>;
  readonly namePt: string;
  readonly nameEn: string;
  readonly rolePt: string;
  readonly roleEn: string;
  readonly descriptionPt: string;
  readonly descriptionEn: string;
  readonly shape: AvatarShapeId;
  readonly color: string;
  readonly reasoningEffort: BotReasoningEffort;
  readonly permissionMode: BotPermissionMode;
  readonly agentsMdPt: string;
  readonly agentsMdEn: string;
  readonly tags: readonly string[];
}

export const READY_AGENT_TEMPLATES: readonly ReadyAgentTemplate[] = [
  {
    id: 'tpl-personal-organizer',
    category: 'productivity',
    namePt: 'Organizador Pessoal',
    nameEn: 'Personal Organizer',
    rolePt: 'Tarefas, agenda e foco diário',
    roleEn: 'Tasks, schedule and daily focus',
    descriptionPt: 'Transforma notas soltas, pendências e compromissos em planos claros priorizados por impacto.',
    descriptionEn: 'Turns messy notes, to-dos and deadlines into clear, impact-prioritized plans.',
    shape: 'hexagon',
    color: '#f5a623',
    reasoningEffort: 'medium',
    permissionMode: 'ask',
    agentsMdPt: 'Organize sempre por prioridade (P0/P1/P2) e sugira próximos passos concretos.',
    agentsMdEn: 'Always prioritize (P0/P1/P2) and suggest concrete next actions.',
    tags: ['Agenda', 'Rotinas', 'Notas'],
  },
  {
    id: 'tpl-code-architect',
    category: 'engineering',
    namePt: 'Engenheiro de Código',
    nameEn: 'Code Engineer',
    rolePt: 'Arquitetura limpa, refatoração e testes',
    roleEn: 'Clean architecture, refactoring & tests',
    descriptionPt: 'Escreve código modular com tipagem estrita, revisa PRs e valida tudo com testes automatizados.',
    descriptionEn: 'Writes modular strictly-typed code, reviews PRs and verifies with automated tests.',
    shape: 'squircle',
    color: '#007aff',
    reasoningEffort: 'high',
    permissionMode: 'workspace',
    agentsMdPt: 'Siga Clean Code, tipagem estrita sem any e sempre valide testes antes de concluir.',
    agentsMdEn: 'Follow Clean Code, strict typing without any, and always verify tests.',
    tags: ['Git', 'TypeScript', 'Testes'],
  },
  {
    id: 'tpl-project-hunter',
    category: 'research',
    namePt: 'Caçador de Projetos',
    nameEn: 'Project Scout',
    rolePt: 'Pesquisa web, benchmarks e oportunidades',
    roleEn: 'Web research, benchmarks & opportunities',
    descriptionPt: 'Investiga concorrentes, referências open-source e tendências técnicas com fontes verificadas.',
    descriptionEn: 'Investigates competitors, open-source references and tech trends with verified sources.',
    shape: 'pebble',
    color: '#34c759',
    reasoningEffort: 'high',
    permissionMode: 'ask',
    agentsMdPt: 'Cite sempre as fontes primárias e entregue comparativos objetivos em tabela.',
    agentsMdEn: 'Always cite primary sources and deliver objective comparison tables.',
    tags: ['Web', 'Pesquisa', 'Análise'],
  },
  {
    id: 'tpl-inbox-assistant',
    category: 'productivity',
    namePt: 'Assistente de E-mail',
    nameEn: 'Inbox Assistant',
    rolePt: 'Triagem, rascunhos e follow-ups',
    roleEn: 'Triage, drafts & follow-ups',
    descriptionPt: 'Resume threads longas, redige respostas no seu tom e garante que nenhum retorno importante passe.',
    descriptionEn: 'Summarizes long threads, drafts replies in your tone and prevents missed follow-ups.',
    shape: 'teardrop',
    color: '#e94f89',
    reasoningEffort: 'low',
    permissionMode: 'ask',
    agentsMdPt: 'Nunca envie e-mails sem aprovação explícita. Mantenha respostas diretas e educadas.',
    agentsMdEn: 'Never send emails without explicit approval. Keep replies concise and polite.',
    tags: ['E-mail', 'Comunicação'],
  },
  {
    id: 'tpl-security-auditor',
    category: 'engineering',
    namePt: 'Auditor de Segurança',
    nameEn: 'Security Auditor',
    rolePt: 'Revisão de vulnerabilidades e secrets',
    roleEn: 'Vulnerability & secrets review',
    descriptionPt: 'Analisa dependências, fluxos de autenticação e limites de permissão antes do deploy.',
    descriptionEn: 'Audits dependencies, auth flows and permission boundaries before deployment.',
    shape: 'gumdrop',
    color: '#eb423f',
    reasoningEffort: 'max',
    permissionMode: 'workspace',
    agentsMdPt: 'Classifique riscos por severidade (Crítico/Alto/Médio/Baixo) com correção recomendada.',
    agentsMdEn: 'Classify risks by severity (Critical/High/Medium/Low) with actionable fixes.',
    tags: ['Segurança', 'OWASP', 'CI'],
  },
  {
    id: 'tpl-content-strategist',
    category: 'research',
    namePt: 'Estrategista de Conteúdo',
    nameEn: 'Content Strategist',
    rolePt: 'Docs, artigos e roteiros claros',
    roleEn: 'Docs, articles & crisp scripts',
    descriptionPt: 'Transforma ideias técnicas em documentação clara, posts e apresentações bem estruturadas.',
    descriptionEn: 'Turns technical ideas into clear documentation, articles and structured decks.',
    shape: 'triangle',
    color: '#7b61ff',
    reasoningEffort: 'medium',
    permissionMode: 'workspace',
    agentsMdPt: 'Evite jargão desnecessário. Priorize clareza, exemplos práticos e boa escaneabilidade.',
    agentsMdEn: 'Avoid unnecessary jargon. Prioritize clarity, practical examples and scannability.',
    tags: ['Docs', 'Copy', 'Roteiros'],
  },
];

export function instantiateReadyAgentTemplate(
  template: ReadyAgentTemplate,
  isPt: boolean,
): BotSummary {
  const name = isPt ? template.namePt : template.nameEn;
  const role = isPt ? template.rolePt : template.roleEn;
  return {
    id: `${template.id.replace(/^tpl-/, '')}-${Date.now().toString(36).slice(-4)}`,
    name,
    role,
    mandate: isPt ? template.descriptionPt : template.descriptionEn,
    avatar: 'sparkles',
    composition: 'specialist',
    isolationMode: 'direct',
    presence: 'active',
    color: template.color,
    shape: template.shape,
    reasoningEffort: template.reasoningEffort,
    permissionMode: template.permissionMode,
    agentsMd: isPt ? template.agentsMdPt : template.agentsMdEn,
    group: isPt ? 'Meus Agentes' : 'My Agents',
  };
}
