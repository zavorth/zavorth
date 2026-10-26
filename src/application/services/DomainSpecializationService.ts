import fs from 'fs';
import path from 'path';
import { config } from '../../shared/config/index.js';
import type {
ZavorthDomainId,
  ZavorthDomainProfile,
  ZavorthDomainResolution,
  ZavorthDomainSpecializationContract,
} from '../../contracts/core/DomainSpecializationContract.js';

type FileSystemLike = {
  existsSync: typeof fs.existsSync;
  mkdirSync: typeof fs.mkdirSync;
  readFileSync: typeof fs.readFileSync;
  writeFileSync: typeof fs.writeFileSync;
  unlinkSync: typeof fs.unlinkSync;
};

export type DomainSpecializationServiceOptions = {
  projectRoot?: string;
  fs?: Partial<FileSystemLike>;
};

export type DomainResolveInput = {
  domainId?: ZavorthDomainId;
  intent?: string;
};

const DOMAIN_CATALOG: ZavorthDomainProfile[] = [
  {
    id: 'software-engineering',
    label: 'Software Engineering',
    audience: 'developers, architects, QA',
    vocabulary: ['api', 'sdk', 'refactor', 'dependency', 'ci/cd', 'unit test', 'deploy'],
    preferredTools: ['shell.execute', 'file.read', 'file.write', 'subagent.delegate'],
    assumptions: ['code quality matters', 'tests are expected', 'version control is used'],
    commonWorkflows: ['feature-branch', 'bug-fix', 'code-review', 'refactor'],
  },
  {
    id: 'data-science',
    label: 'Data Science',
    audience: 'analysts, data engineers, ML engineers',
    vocabulary: ['dataset', 'model', 'pipeline', 'feature', 'training', 'inference', 'eda'],
    preferredTools: ['file.read', 'shell.execute', 'subagent.delegate'],
    assumptions: ['data quality is critical', 'reproducibility matters', 'notebooks are common'],
    commonWorkflows: ['eda', 'model-training', 'data-pipeline', 'reporting'],
  },
  {
    id: 'devops',
    label: 'DevOps',
    audience: 'SRE, platform engineers, ops',
    vocabulary: ['container', 'kubernetes', 'terraform', 'pipeline', 'monitoring', 'incident'],
    preferredTools: ['shell.execute', 'file.read', 'file.write', 'network.fetch'],
    assumptions: ['infrastructure as code', 'automation over manual', 'observability is key'],
    commonWorkflows: ['deploy', 'incident-response', 'infra-change', 'monitoring-setup'],
  },
  {
    id: 'creative-writing',
    label: 'Creative Writing',
    audience: 'writers, content creators, marketers',
    vocabulary: ['draft', 'tone', 'audience', 'narrative', 'copy', 'edit', 'publish'],
    preferredTools: ['file.read', 'file.write'],
    assumptions: ['voice matters', 'iteration is normal', 'feedback is valuable'],
    commonWorkflows: ['brainstorm', 'draft', 'edit', 'publish'],
  },
  {
    id: 'business-ops',
    label: 'Business Operations',
    audience: 'managers, founders, operators',
    vocabulary: ['kpi', 'okr', 'process', 'workflow', 'stakeholder', 'budget', 'roadmap'],
    preferredTools: ['file.read', 'file.write', 'network.fetch'],
    assumptions: ['clarity over perfection', 'decisions need context', 'time is scarce'],
    commonWorkflows: ['planning', 'reporting', 'process-improvement', 'decision-making'],
  },
  {
    id: 'research',
    label: 'Research',
    audience: 'researchers, academics, scientists',
    vocabulary: ['hypothesis', 'methodology', 'findings', 'peer-review', 'citation', 'dataset'],
    preferredTools: ['network.fetch', 'file.read', 'file.write'],
    assumptions: ['evidence matters', 'sources must be cited', 'reproducibility is key'],
    commonWorkflows: ['literature-review', 'experiment', 'analysis', 'paper-writing'],
  },
  {
    id: 'education',
    label: 'Education',
    audience: 'teachers, students, trainers',
    vocabulary: ['curriculum', 'lesson', 'assessment', 'learning-objective', 'rubric'],
    preferredTools: ['file.read', 'file.write'],
    assumptions: ['scaffolding helps', 'feedback is formative', 'diverse learners exist'],
    commonWorkflows: ['lesson-planning', 'assessment-creation', 'feedback', 'content-curation'],
  },
  {
    id: 'healthcare',
    label: 'Healthcare',
    audience: 'clinicians, health admins, researchers',
    vocabulary: ['patient', 'diagnosis', 'protocol', 'compliance', 'hipaa', 'clinical'],
    preferredTools: ['file.read', 'file.write'],
    assumptions: ['privacy is paramount', 'accuracy is critical', 'regulations apply'],
    commonWorkflows: ['documentation', 'protocol-review', 'research', 'compliance-check'],
  },
  {
    id: 'legal',
    label: 'Legal',
    audience: 'lawyers, compliance officers, paralegals',
    vocabulary: ['contract', 'clause', 'jurisdiction', 'compliance', 'liability', 'precedent'],
    preferredTools: ['file.read', 'file.write', 'network.fetch'],
    assumptions: ['precision is essential', 'citations matter', 'confidentiality is critical'],
    commonWorkflows: ['contract-review', 'research', 'drafting', 'compliance-audit'],
  },
  {
    id: 'finance',
    label: 'Finance',
    audience: 'accountants, analysts, CFOs',
    vocabulary: ['revenue', 'expense', 'forecast', 'audit', 'compliance', 'roi'],
    preferredTools: ['file.read', 'file.write', 'network.fetch'],
    assumptions: ['numbers must be accurate', 'regulations apply', 'transparency is key'],
    commonWorkflows: ['reporting', 'forecasting', 'audit', 'analysis'],
  },
  {
    id: 'general',
    label: 'General',
    audience: 'everyone',
    vocabulary: [],
    preferredTools: ['file.read', 'file.write'],
    assumptions: ['be helpful', 'be clear', 'be concise'],
    commonWorkflows: [],
  },
];

export class DomainSpecializationService {
  private readonly projectRoot: string;
  private readonly fs: FileSystemLike;

  constructor(options: DomainSpecializationServiceOptions = {}) {
    this.projectRoot = path.resolve(options.projectRoot || config.projectRoot);
    this.fs = {
      existsSync: options.fs?.existsSync || fs.existsSync.bind(fs),
      mkdirSync: options.fs?.mkdirSync || fs.mkdirSync.bind(fs),
      readFileSync: options.fs?.readFileSync || fs.readFileSync.bind(fs),
      writeFileSync: options.fs?.writeFileSync || fs.writeFileSync.bind(fs),
      unlinkSync: options.fs?.unlinkSync || fs.unlinkSync.bind(fs),
    };
  }

  public listDomains(): ZavorthDomainProfile[] {
    return [...DOMAIN_CATALOG];
  }

  public resolve(input: DomainResolveInput): ZavorthDomainResolution {
    if (input.domainId) {
      const domain = DOMAIN_CATALOG.find((d) => d.id === input.domainId);
      if (domain) {
        return { domainId: domain.id, confidence: 'explicit', reason: `Explicit selection: ${domain.id}`, matchedSignals: [] };
      }
    }
    const intentText = String(input.intent || '').trim().toLowerCase();
    if (intentText) {
      const domainSignals: Record<ZavorthDomainId, string[]> = {
        'software-engineering': ['programming', 'refactoring', 'refactor', 'code', 'coding', 'typescript', 'javascript', 'bug', 'software', 'developer', 'api', 'sdk', 'unit test'],
        'data-science': ['dataset', 'machine learning', 'ml', 'data science', 'training', 'inference', 'eda', 'notebook'],
        'devops': ['devops', 'kubernetes', 'terraform', 'container', 'docker', 'monitoring', 'incident', 'sre'],
        'creative-writing': ['creative writing', 'copywriting', 'narrative', 'story', 'draft', 'tone'],
        'business-ops': ['kpi', 'okr', 'stakeholder', 'roadmap', 'business ops', 'operations'],
        'research': ['hypothesis', 'methodology', 'peer-review', 'citation', 'literature review', 'academic'],
        'education': ['curriculum', 'lesson', 'assessment', 'rubric', 'teaching', 'student'],
        'healthcare': ['patient', 'diagnosis', 'clinical', 'hipaa', 'healthcare', 'medical'],
        'legal': ['contract', 'clause', 'jurisdiction', 'liability', 'precedent', 'legal'],
        'finance': ['revenue', 'expense', 'forecast', 'audit', 'roi', 'financial', 'finance'],
        'general': [],
      };
      let bestDomain: ZavorthDomainProfile | null = null;
      let bestSignals: string[] = [];
      for (const domain of DOMAIN_CATALOG) {
        if (domain.id === 'general') {
          continue;
        }
        const candidates = new Set<string>([
          ...domain.vocabulary.map((v) => v.toLowerCase()),
          ...domain.commonWorkflows.map((w) => w.toLowerCase()),
          ...(domainSignals[domain.id] || []),
        ]);
        const matched = Array.from(candidates).filter((signal) => signal && intentText.includes(signal));
        if (matched.length > bestSignals.length) {
          bestDomain = domain;
          bestSignals = matched;
        }
      }
      if (bestDomain && bestSignals.length > 0) {
        return {
          domainId: bestDomain.id,
          confidence: 'high',
          reason: `Matched intent signals for ${bestDomain.id}: ${bestSignals.join(', ')}`,
          matchedSignals: bestSignals,
        };
      }
    }
    return { domainId: 'general', confidence: 'fallback', reason: 'No explicit domain selected', matchedSignals: [] };
  }

  public buildContract(input: DomainResolveInput): ZavorthDomainSpecializationContract {
    const resolution = this.resolve(input);
    const domain = DOMAIN_CATALOG.find((d) => d.id === resolution.domainId) || DOMAIN_CATALOG.find((d) => d.id === 'general')!;
    return {
      schemaVersion: 1,
      surface: 'domain-specialization',
      selected: {
        domainId: domain.id,
        vocabulary: domain.vocabulary,
        preferredTools: domain.preferredTools,
        assumptions: domain.assumptions,
      },
      resolution,
      domains: this.listDomains(),
    };
  }

  public applyDomain(domainId: ZavorthDomainId): void {
    const filePath = path.join(this.projectRoot, 'DOMAIN.md');
    const domain = DOMAIN_CATALOG.find((d) => d.id === domainId) || DOMAIN_CATALOG.find((d) => d.id === 'general')!;
    const content = [
      `# DOMAIN.md - Active Domain Specialization`,
      ``,
      `- **Domain:** ${domain.label}`,
      `- **Audience:** ${domain.audience}`,
      `- **Vocabulary:** ${domain.vocabulary.join(', ') || 'general'}`,
      `- **Preferred tools:** ${domain.preferredTools.join(', ')}`,
      ``,
      `## Assumptions`,
      ``,
      ...domain.assumptions.map((a) => `- ${a}`),
      ``,
      `## Common workflows`,
      ``,
      ...domain.commonWorkflows.map((w) => `- ${w}`),
    ].join('\n');
    this.writeText(filePath, content);
  }

  public renderText(contract: ZavorthDomainSpecializationContract): string {
    const d = contract.selected;
    const r = contract.resolution;
    const lines = [
      `Domain: ${d.domainId} (${r.confidence})`,
      `Reason: ${r.reason}`,
      d.vocabulary.length > 0 ? `Vocabulary: ${d.vocabulary.join(', ')}` : '',
      `Assumptions: ${d.assumptions.join('; ')}`,
      `Tools: ${d.preferredTools.join(', ')}`,
    ].filter(Boolean);
    return lines.join('\n');
  }

  private writeText(filePath: string, content: string): void {
    this.fs.mkdirSync(path.dirname(filePath), { recursive: true });
    this.fs.writeFileSync(filePath, `${content.trimEnd()}\n`, 'utf8');
  }
}
