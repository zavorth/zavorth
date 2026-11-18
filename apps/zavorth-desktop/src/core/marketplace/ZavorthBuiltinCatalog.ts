import type { MarketplaceItem } from '@zavorth/ui';

/**
 * Canonical built-in Plugins, MCP Bridges, and Native Skills bundled with Zavorth.
 *
 * Extracted directly from Zavorth's internal plugin marketplace, curated catalog,
 * MCP bridge definitions, and native skill-library manifests so standalone and
 * offline sessions stay in sync with the live gateway catalog.
 */
export const ZAVORTH_BUILTIN_PLUGINS: readonly MarketplaceItem[] = [
  {
    "id": "zavorth-ai-safety",
    "name": "AI Safety Researcher",
    "description": "AI safety, alignment testing, and red-team verification.",
    "installed": true,
    "author": "Zavorth",
    "section": "infrastructure",
    "brandIcon": "security",
    "capabilities": [
      "safety",
      "alignment",
      "red-team"
    ],
    "category": "plugins",
    "version": "1.0.0"
  },
  {
    "id": "zavorth-llm-router",
    "name": "LLM Router",
    "description": "Per-task model routing, fallback chains, and token cost budgets.",
    "installed": true,
    "author": "Zavorth",
    "section": "infrastructure",
    "brandIcon": "openrouter",
    "capabilities": [
      "llm",
      "routing",
      "cost-optimization"
    ],
    "category": "plugins",
    "version": "1.0.0"
  },
  {
    "id": "zavorth-vision",
    "name": "Vision Service",
    "description": "Image analysis, OCR, and multimodal object inspection.",
    "installed": true,
    "author": "Zavorth",
    "section": "infrastructure",
    "brandIcon": "openai",
    "capabilities": [
      "vision",
      "ocr",
      "multimodal"
    ],
    "category": "plugins",
    "version": "1.0.0"
  },
  {
    "id": "zavorth-analytics",
    "name": "Usage Analytics",
    "description": "Session telemetry tracking, cost ledger, and quality metrics.",
    "installed": true,
    "author": "Zavorth",
    "section": "infrastructure",
    "brandIcon": "posthog",
    "capabilities": [
      "analytics",
      "cost",
      "quality"
    ],
    "category": "plugins",
    "version": "1.0.0"
  },
  {
    "id": "zavorth-edge-computing",
    "name": "Edge Computing Specialist",
    "description": "Edge deployment, IoT bridges, and sandboxed WASM execution.",
    "installed": true,
    "author": "Zavorth",
    "section": "infrastructure",
    "brandIcon": "cloudflare",
    "capabilities": [
      "edge",
      "iot",
      "wasm"
    ],
    "category": "plugins",
    "version": "1.0.0"
  },
  {
    "id": "zavorth-physical-ai",
    "name": "Physical AI Engineer",
    "description": "Physical AI, robotics telemetry, sensor fusion, and digital twins.",
    "installed": true,
    "author": "Zavorth",
    "section": "infrastructure",
    "brandIcon": "memory",
    "capabilities": [
      "robotics",
      "sensor-fusion"
    ],
    "category": "plugins",
    "version": "1.0.0"
  },
  {
    "id": "sales-pack",
    "name": "Zavorth Sales Amplifier",
    "description": "Intelligent sales intelligence, voice-first coaching, call optimizer and conversions.",
    "installed": true,
    "author": "Zavorth",
    "section": "infrastructure",
    "brandIcon": "sales-pack",
    "capabilities": [
      "sales",
      "voice",
      "intelligence",
      "desktop"
    ],
    "category": "plugins",
    "version": "1.0.0"
  },
  {
    "id": "sec-skill",
    "name": "Security Hardening",
    "description": "Local security auditing, PII guard and workspace egress checks.",
    "installed": true,
    "author": "Zavorth",
    "section": "infrastructure",
    "brandIcon": "sec-skill",
    "capabilities": [
      "security",
      "audit",
      "privacy"
    ],
    "category": "plugins",
    "version": "1.0.0"
  },
  {
    "id": "journey-skill",
    "name": "Journey Skill",
    "description": "Performs guided session step-through skills for onboarding.",
    "installed": true,
    "author": "Zavorth",
    "section": "infrastructure",
    "brandIcon": "journey-skill",
    "capabilities": [
      "onboarding",
      "journey",
      "guide"
    ],
    "category": "plugins",
    "version": "1.0.0"
  },
  {
    "id": "demo-skill",
    "name": "Demo Skill",
    "description": "Avenue-free reference skill, no side effects.",
    "installed": true,
    "author": "Zavorth",
    "section": "infrastructure",
    "brandIcon": "demo-skill",
    "capabilities": [
      "demo"
    ],
    "category": "plugins",
    "version": "1.0.0"
  },
  {
    "id": "writer",
    "name": "Writer",
    "description": "Painless, deterministic written outputs and summaries.",
    "installed": true,
    "author": "Zavorth",
    "section": "infrastructure",
    "brandIcon": "writer",
    "capabilities": [
      "write",
      "document",
      "summary"
    ],
    "category": "plugins",
    "version": "1.0.0"
  },
  {
    "id": "filesystem",
    "name": "Filesystem MCP",
    "description": "Read and write local workspace files via governed MCP protocol.",
    "installed": true,
    "author": "Zavorth",
    "section": "infrastructure",
    "brandIcon": "mcp",
    "capabilities": [
      "MCP",
      "Filesystem"
    ],
    "category": "plugins"
  },
  {
    "id": "memory-kg",
    "name": "Knowledge Graph Memory MCP",
    "description": "Persistent entity graph and semantic memory node retrieval.",
    "installed": true,
    "author": "Zavorth",
    "section": "infrastructure",
    "brandIcon": "memory",
    "capabilities": [
      "MCP",
      "Knowledge"
    ],
    "category": "plugins"
  },
  {
    "id": "github",
    "name": "GitHub MCP",
    "description": "Interact with GitHub repositories, pull requests, issues, and checks.",
    "installed": false,
    "author": "Zavorth",
    "section": "infrastructure",
    "brandIcon": "github",
    "capabilities": [
      "MCP",
      "Development"
    ],
    "category": "plugins"
  },
  {
    "id": "postgres",
    "name": "PostgreSQL MCP",
    "description": "Inspect database schemas and execute read-only SQL queries.",
    "installed": false,
    "author": "Zavorth",
    "section": "infrastructure",
    "brandIcon": "postgres",
    "capabilities": [
      "MCP",
      "Database"
    ],
    "category": "plugins"
  },
  {
    "id": "playwright",
    "name": "Playwright Browser MCP",
    "description": "Automate browser navigation, visual checks, and DOM capture.",
    "installed": false,
    "author": "Zavorth",
    "section": "infrastructure",
    "brandIcon": "playwright",
    "capabilities": [
      "MCP",
      "Automation"
    ],
    "category": "plugins"
  },
  {
    "id": "sqlite",
    "name": "SQLite MCP",
    "description": "Local SQLite database querying and schema exploration bridge.",
    "installed": false,
    "author": "Zavorth",
    "section": "infrastructure",
    "brandIcon": "sqlite",
    "capabilities": [
      "MCP",
      "Database"
    ],
    "category": "plugins"
  }
] as const;

export const ZAVORTH_BUILTIN_SKILLS: readonly MarketplaceItem[] = [
  {
    "id": "skill:debugging",
    "name": "Debugging",
    "description": "Use this skill when the user reports an error, bug, failure, freeze, unexpected behavior, broken test, stack trace, or when root-cause diagnosis and disciplined validation are need",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "debugging",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:discover-research",
    "name": "Discover Research",
    "description": "Use this skill when the user asks for research, literature review, reference mapping, source comparison, academic synthesis, research questions, methodology design, or an evidence-",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "discover-research",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:agent-orchestrator",
    "name": "Agent Orchestrator",
    "description": "Choose, combine, and sequence Zavorth skills or future subagents without inventing ungoverned workers.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "agent-orchestrator",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:channel-response-design",
    "name": "Channel Response Design",
    "description": "Shape dense, consistent responses for Telegram, WhatsApp, Signal, Discord, iMessage, CLI, and dashboard surfaces.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "channel-response-design",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:code-review",
    "name": "Code Review",
    "description": "Review implementation changes for correctness, maintainability, regressions, and missing tests.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "code-review",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:compact-channel-reply",
    "name": "Compact Channel Reply",
    "description": "Shape short, high-signal replies for mobile, chat, CLI, and status surfaces.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "compact-channel-reply",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:dashboard-ops",
    "name": "Dashboard Ops",
    "description": "Translate runtime state into dense operational dashboard cards, tables, filters, and safe action models.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "dashboard-ops",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:document-analysis",
    "name": "Document Analysis",
    "description": "Extract structure, evidence, risks, decisions, and next actions from documents and long-form material.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "document-analysis",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:governed-test-loop",
    "name": "Governed Test Loop",
    "description": "Plan a test-first implementation loop through Zavorth preview, approval, execution gates, and receipts.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "governed-test-loop",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:guided-plan-review",
    "name": "Guided Plan Review",
    "description": "Clarify complex plans with one focused question at a time before implementation.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "guided-plan-review",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:incident-triage",
    "name": "Incident Triage",
    "description": "Prioritize errors, degraded integrations, security alerts, regressions, and recovery steps.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "incident-triage",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:large-skill-absorption",
    "name": "Large Skill Absorption",
    "description": "Plan safe chunking, indexing, summarization, and normalization for oversized skill libraries.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "large-skill-absorption",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:memory-curator",
    "name": "Memory Curator",
    "description": "Decide what should be remembered, summarized, retained, redacted, or forgotten under data-lifecycle policy.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "memory-curator",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:mod-authoring",
    "name": "Mod Authoring",
    "description": "Turn operator requests into governed mods and extensions of any kind (runtime hooks and rules, Prism visual templates, MCP servers, plugins, tool and skill toggles) through the cen",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "mod-authoring",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:prompt-injection-defense",
    "name": "Prompt Injection Defense",
    "description": "Classify untrusted content, isolate instructions, and produce mitigations for prompt-injection surfaces.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "prompt-injection-defense",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:provider-doctor",
    "name": "Provider Doctor",
    "description": "Diagnose provider, model, credential-ref, rate-limit, and routing readiness without exposing raw secrets.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "provider-doctor",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:repo-map",
    "name": "Repo Map",
    "description": "Map repository structure, ownership boundaries, important entrypoints, and high-risk modules.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "repo-map",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:review-council",
    "name": "Review Council",
    "description": "Run a multi-reviewer governed review with isolated specialist lenses, a blind reviewer, cross-verification against real code, and an approval-gated fix loop.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "review-council",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:security-audit",
    "name": "Security Audit",
    "description": "Review code, runtime, policies, prompts, channels, and tools for security risks with evidence-first findings.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "security-audit",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:task-planning",
    "name": "Task Planning",
    "description": "Break unclear goals into safe execution plans, acceptance criteria, and checkpoints.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "task-planning",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:user-onboarding",
    "name": "User Onboarding",
    "description": "Guide first-run setup, presets, safe defaults, next steps, and plain-language recovery paths.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "user-onboarding",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:web-research-governed",
    "name": "Web Research Governed",
    "description": "Plan and synthesize web research with source attribution, SSRF-safe fetching, and untrusted content boundaries.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "web-research-governed",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-3d-model-generator",
    "name": "3d Model Generator",
    "description": "3D model generation, mesh editing, rendering setup",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-3d-model-generator",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-academic-citation",
    "name": "Academic Citation",
    "description": "Citation management (APA, MLA, Chicago, IEEE), bibliography generation",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-academic-citation",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-academic-scholar",
    "name": "Academic Scholar",
    "description": "Query academic publication details, summarize abstracts, and cache research bibliographies.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-academic-scholar",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-aesthetic-style-factory",
    "name": "Aesthetic Style Factory",
    "description": "Refine base stylesheets applying premium aesthetics: Glassmorphism, Brutalism, Minimalist, or Sleek Dark Mode.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-aesthetic-style-factory",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-agent-evaluator",
    "name": "Agent Evaluator",
    "description": "Agent evaluation, benchmarking, quality scoring, trajectory analysis",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-agent-evaluator",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-ai-safety-researcher",
    "name": "Ai Safety Researcher",
    "description": "AI safety research, alignment testing, red teaming",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-ai-safety-researcher",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-airflow-orchestrator",
    "name": "Airflow Orchestrator",
    "description": "Apache Airflow DAG management and scheduling",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-airflow-orchestrator",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-airtable-ops",
    "name": "Airtable Ops",
    "description": "Airtable base operations and automations",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-airtable-ops",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-algorithmic-svg-designer",
    "name": "Algorithmic Svg Designer",
    "description": "Generate advanced mathematical and algorithmic layouts using clean, responsive SVG vectors.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-algorithmic-svg-designer",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-animation-maker",
    "name": "Animation Maker",
    "description": "Animation creation, keyframe editing, export workflows",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-animation-maker",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-ansible-automation",
    "name": "Ansible Automation",
    "description": "Ansible playbook execution, inventory management, role creation",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-ansible-automation",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-apache-spark",
    "name": "Apache Spark",
    "description": "Spark job management, DataFrame operations, cluster configuration",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-apache-spark",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-api-ledger-control",
    "name": "Api Ledger Control",
    "description": "Track model tokens and financial costs against local usage limits.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-api-ledger-control",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-api-security-tester",
    "name": "Api Security Tester",
    "description": "API security testing, OWASP API Top 10 checks, auth validation",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-api-security-tester",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-app-launcher",
    "name": "App Launcher",
    "description": "Safely execute external CLI tools or desktop applications inside path-safe containment.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-app-launcher",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-argocd-deployer",
    "name": "Argocd Deployer",
    "description": "ArgoCD app deployment, sync, and rollback",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-argocd-deployer",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-arxiv-researcher",
    "name": "Arxiv Researcher",
    "description": "arXiv paper search, abstract analysis, citation extraction",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-arxiv-researcher",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-audio-editor",
    "name": "Audio Editor",
    "description": "Audio editing, mixing, and mastering",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-audio-editor",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-audio-signal-editor",
    "name": "Audio Signal Editor",
    "description": "Trim, normalize volume, and apply noise filters to local audio assets.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-audio-signal-editor",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-audio-whisper-transcribe",
    "name": "Audio Whisper Transcribe",
    "description": "Transcribe voice notes and audio clips to text with timestamps and summary digests.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-audio-whisper-transcribe",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-aws-cloud-ops",
    "name": "Aws Cloud Ops",
    "description": "AWS services management (EC2, S3, Lambda, RDS, CloudFormation)",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-aws-cloud-ops",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-axolotl-trainer",
    "name": "Axolotl Trainer",
    "description": "Axolotl fine-tuning framework and training configs",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-axolotl-trainer",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-azure-cloud-ops",
    "name": "Azure Cloud Ops",
    "description": "Azure services management (VMs, Blob, Functions, SQL)",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-azure-cloud-ops",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-better-auth-engineer",
    "name": "Better Auth Engineer",
    "description": "Implement, structure, and audit secure authentication handlers (Better Auth/Auth0) and 2FA flows.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-better-auth-engineer",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-bioinformatics",
    "name": "Bioinformatics",
    "description": "Bioinformatics analysis and sequence alignment",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-bioinformatics",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-blender-3d",
    "name": "Blender 3d",
    "description": "Blender 3D modeling automation and rendering",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-blender-3d",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-blockchain-auditor",
    "name": "Blockchain Auditor",
    "description": "Audit Solidity/Rust smart contracts for reentrancy, access leaks, and static vulnerabilities.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-blockchain-auditor",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-brand-kit-compiler",
    "name": "Brand Kit Compiler",
    "description": "Compile unified brand guidelines, logo spacing directives, and typographic systems.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-brand-kit-compiler",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-browser-operator",
    "name": "Browser Operator",
    "description": "Inspect and verify browser flows, dashboards, local pages, and web UI behavior.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-browser-operator",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-business-writer",
    "name": "Business Writer",
    "description": "Professional business writing — proposals, plans, executive summaries, correspondence",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-business-writer",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-canva-creator",
    "name": "Canva Creator",
    "description": "Canva design creation, template customization, export",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-canva-creator",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-clickhouse-analytics",
    "name": "Clickhouse Analytics",
    "description": "Query analytical databases, process Parquet/CSV files locally, and optimize ClickHouse CTL setups.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-clickhouse-analytics",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-cloudflare-workers",
    "name": "Cloudflare Workers",
    "description": "Build, bundle, test, and deploy Serverless Workers, KV stores, and D1 databases using Wrangler.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-cloudflare-workers",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-cognitive-prompt-optimizer",
    "name": "Cognitive Prompt Optimizer",
    "description": "Refine prompts and cognitive instructions to avoid instruction smuggling or model ambiguity.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-cognitive-prompt-optimizer",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-commercial-sales",
    "name": "Commercial Sales",
    "description": "Commercial sales intelligence, lead qualification, multi-channel objection resolution, and governed discount policies",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-commercial-sales",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-communication-control",
    "name": "Communication Control",
    "description": "Draft, route, approve, and audit messages across configured communication channels.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-communication-control",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-compliance-checker",
    "name": "Compliance Checker",
    "description": "GDPR/SOC2/HIPAA compliance checks, gap analysis, remediation plans",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-compliance-checker",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-content-calendar",
    "name": "Content Calendar",
    "description": "Editorial planning — content calendars, topic ideation, platform-specific scheduling, content mix",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-content-calendar",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-contract-reviewer",
    "name": "Contract Reviewer",
    "description": "Contract analysis — risk flagging, plain-language translation, checklist generation, clause comparison",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-contract-reviewer",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-conversation-review",
    "name": "Conversation Review",
    "description": "Review past user feedback, chats, and runtime outcomes to improve memory, context, prompts, and product behavior.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-conversation-review",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-credential-vault-bridge",
    "name": "Credential Vault Bridge",
    "description": "Retrieve keys and credentials from local 1Password/KeePass under lease policies.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-credential-vault-bridge",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-data-analysis",
    "name": "Data Analysis",
    "description": "Analyze structured data, spreadsheets, CSVs, logs, and metrics with reproducible steps.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-data-analysis",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-data-science-plot",
    "name": "Data Science Plot",
    "description": "Run statistical calculations and render charts/plots from CSV datasets locally.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-data-science-plot",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-data-storyteller",
    "name": "Data Storyteller",
    "description": "Transform data into narratives — insight extraction, visualization recommendations, stakeholder summaries",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-data-storyteller",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-dataset-preparer",
    "name": "Dataset Preparer",
    "description": "Dataset preparation, cleaning, splitting, format conversion",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-dataset-preparer",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-dbt-transformer",
    "name": "Dbt Transformer",
    "description": "dbt model development, testing, and documentation",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-dbt-transformer",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-dcf-modeler",
    "name": "Dcf Modeler",
    "description": "DCF valuation model and sensitivity analysis",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-dcf-modeler",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-dependency-auditor",
    "name": "Dependency Auditor",
    "description": "Supply chain security audit, license compliance, outdated dependency detection",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-dependency-auditor",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-design-system-manager",
    "name": "Design System Manager",
    "description": "Centralize and manage UI design tokens, including color palettes, typography, spacing, and CSS global variables.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-design-system-manager",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-dev-workbench",
    "name": "Dev Workbench",
    "description": "Plan, inspect, patch, test, and verify software changes through governed Zavorth workflows.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-dev-workbench",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-devops-docker-manager",
    "name": "Devops Docker Manager",
    "description": "Control state, execute commands, and fetch diagnostic logs for local Docker containers.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-devops-docker-manager",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-diagram-generator",
    "name": "Diagram Generator",
    "description": "Render clean architecture designs and diagrams from text spec scripts.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-diagram-generator",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-discord-server-ops",
    "name": "Discord Server Ops",
    "description": "Discord server admin, role management, channel configuration",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-discord-server-ops",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-documentation-coauthor",
    "name": "Documentation Coauthor",
    "description": "Draft, edit, and co-author high-end technical documentations and tutorials.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-documentation-coauthor",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-dspy-builder",
    "name": "Dspy Builder",
    "description": "DSPy prompt programming and module optimization",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-dspy-builder",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-edge-computing-specialist",
    "name": "Edge Computing Specialist",
    "description": "Edge deployment, IoT, embedded systems, real-time processing",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-edge-computing-specialist",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-email-campaign",
    "name": "Email Campaign",
    "description": "Email campaign management, template design, analytics tracking",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-email-campaign",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-email-client-manager",
    "name": "Email Client Manager",
    "description": "Manage client communications by drafting, sending, and triaging emails safely.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-email-client-manager",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-etl-pipeline",
    "name": "Etl Pipeline",
    "description": "ETL pipeline design, data transformation, workflow orchestration",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-etl-pipeline",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-evm-developer",
    "name": "Evm Developer",
    "description": "EVM smart contracts with Solidity and Foundry",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-evm-developer",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-figma-design",
    "name": "Figma Design",
    "description": "Figma file operations, component extraction, design tokens",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-figma-design",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-figma-to-code",
    "name": "Figma To Code",
    "description": "Figma design to code component extraction",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-figma-to-code",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-file-document-understanding",
    "name": "File Document Understanding",
    "description": "Locate, read, extract, and explain user-approved documents and files.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-file-document-understanding",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-financial-reporter",
    "name": "Financial Reporter",
    "description": "Financial report generation and statement analysis",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-financial-reporter",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-flutter-app-builder",
    "name": "Flutter App Builder",
    "description": "Scaffold Flutter mobile layouts, manage state models, and verify Dart compilation.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-flutter-app-builder",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-gcp-cloud-ops",
    "name": "Gcp Cloud Ops",
    "description": "GCP services management (GCE, GCS, Cloud Functions, BigQuery)",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-gcp-cloud-ops",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-git-workflow-governor",
    "name": "Git Workflow Governor",
    "description": "Governor for local Git actions, diff audits, commit validations, and branch management.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-git-workflow-governor",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-google-workspace",
    "name": "Google Workspace",
    "description": "Google Docs/Sheets/Slides integration via API",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-google-workspace",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-grafana-dashboard",
    "name": "Grafana Dashboard",
    "description": "Grafana dashboard creation, query writing, alert configuration",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-grafana-dashboard",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-hyperliquid-trader",
    "name": "Hyperliquid Trader",
    "description": "Hyperliquid DEX trading and position management",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-hyperliquid-trader",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-interactive-debugging",
    "name": "Interactive Debugging",
    "description": "Attach debug hooks, interpret stack traces, and test patches for local runtimes.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-interactive-debugging",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-istio-mesh",
    "name": "Istio Mesh",
    "description": "Istio service mesh configuration and security",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-istio-mesh",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-jira-connector",
    "name": "Jira Connector",
    "description": "Jira integration, issue management, sprint planning",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-jira-connector",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-jupyter-notebook",
    "name": "Jupyter Notebook",
    "description": "Jupyter notebook creation, execution, and export",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-jupyter-notebook",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-kafka-streamer",
    "name": "Kafka Streamer",
    "description": "Apache Kafka topic and streaming management",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-kafka-streamer",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-kubernetes-orchestrator",
    "name": "Kubernetes Orchestrator",
    "description": "K8s deployment, scaling, monitoring, pod management",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-kubernetes-orchestrator",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-lbo-modeler",
    "name": "Lbo Modeler",
    "description": "Leveraged Buyout model and returns analysis",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-lbo-modeler",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-linear-issues",
    "name": "Linear Issues",
    "description": "Linear issue tracking, project management, cycle planning",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-linear-issues",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-market-research",
    "name": "Market Research",
    "description": "Market research, competitor analysis, trend identification",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-market-research",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-media-generation-review",
    "name": "Media Generation Review",
    "description": "Prepare, validate, and review image, audio, video, and TTS generation requests.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-media-generation-review",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-media-watermarker",
    "name": "Media Watermarker",
    "description": "Embed visual watermarks and secure cryptographic tags inside generated assets.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-media-watermarker",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-meeting-facilitator",
    "name": "Meeting Facilitator",
    "description": "Meeting agendas, minutes, action items, decision frameworks, follow-up tracking",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-meeting-facilitator",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-meme-generator",
    "name": "Meme Generator",
    "description": "Meme creation with templates, text overlay, social sharing",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-meme-generator",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-merger-modeler",
    "name": "Merger Modeler",
    "description": "M&A merger model and accretion/dilution analysis",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-merger-modeler",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-microsoft-365",
    "name": "Microsoft 365",
    "description": "Office 365 integration (Word, Excel, PowerPoint, Outlook)",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-microsoft-365",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-ml-experiment-tracker",
    "name": "Ml Experiment Tracker",
    "description": "MLflow/W&B integration, experiment logging, metric comparison",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-ml-experiment-tracker",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-mlflow-manager",
    "name": "Mlflow Manager",
    "description": "MLflow experiment management and model registry",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-mlflow-manager",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-model-fine-tuner",
    "name": "Model Fine Tuner",
    "description": "Model fine-tuning workflows, hyperparameter optimization, training management",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-model-fine-tuner",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-model-routing",
    "name": "Model Routing",
    "description": "Route requests across connected providers, selected models, and effort levels without treating UI labels as decoration.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-model-routing",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-multiagent-swarm",
    "name": "Multiagent Swarm",
    "description": "Delegate tasks to multiple local agent sub-processes and synthesize outputs.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-multiagent-swarm",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-music-composer",
    "name": "Music Composer",
    "description": "AI music generation, MIDI editing, audio mixing",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-music-composer",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-netlify-edge-deployer",
    "name": "Netlify Edge Deployer",
    "description": "Configure netlify.toml files, manage edge functions, and execute site deployments.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-netlify-edge-deployer",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-nft-creator",
    "name": "Nft Creator",
    "description": "NFT creation, metadata generation, marketplace listing",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-nft-creator",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-notion-coordinator",
    "name": "Notion Coordinator",
    "description": "Coordinate tasks, updates, and documents with official Notion workspaces.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-notion-coordinator",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-notion-database",
    "name": "Notion Database",
    "description": "Notion database operations and automations",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-notion-database",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-obsidian-sync",
    "name": "Obsidian Sync",
    "description": "Integrate, sync, and format notes inside local Obsidian vaults.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-obsidian-sync",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-office-pdf-extractor",
    "name": "Office Pdf Extractor",
    "description": "Extract text, structure, tables, and metadata from local Word, Excel, and PDF files.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-office-pdf-extractor",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-ops-runtime",
    "name": "Ops Runtime",
    "description": "Diagnose runtime readiness, services, channels, providers, logs, and operator health.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-ops-runtime",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-osint-investigator",
    "name": "Osint Investigator",
    "description": "Open Source Intelligence gathering and analysis",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-osint-investigator",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-package-runtime-solver",
    "name": "Package Runtime Solver",
    "description": "Solve package dependency conflicts, missing runtimes, and lockfile errors locally.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-package-runtime-solver",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-pandas-dataframe",
    "name": "Pandas Dataframe",
    "description": "Pandas DataFrame operations, data manipulation, analysis",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-pandas-dataframe",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-patent-searcher",
    "name": "Patent Searcher",
    "description": "Patent database search, prior art analysis, claim comparison",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-patent-searcher",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-peft-lora",
    "name": "Peft Lora",
    "description": "PEFT/LoRA adapter training, merge, and export",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-peft-lora",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-penetration-tester",
    "name": "Penetration Tester",
    "description": "Automated pentest workflows, vulnerability assessment, report generation",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-penetration-tester",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-personal-finance",
    "name": "Personal Finance",
    "description": "Budgeting, expense analysis, investment simulation, financial health reports",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-personal-finance",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-physical-ai-engineer",
    "name": "Physical Ai Engineer",
    "description": "Physical AI, robotics, sensor fusion, NVIDIA Omniverse",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-physical-ai-engineer",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-playwright-qa-engineer",
    "name": "Playwright Qa Engineer",
    "description": "Execute automated browser tests with Playwright or Puppeteer to verify route status and UI flows.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-playwright-qa-engineer",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-podcast-producer",
    "name": "Podcast Producer",
    "description": "Podcast recording, editing, publishing, RSS feed management",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-podcast-producer",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-postgres-sql-wizard",
    "name": "Postgres Sql Wizard",
    "description": "Design, optimize, audit, and secure PostgreSQL databases and Row Level Security (RLS) policies.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-postgres-sql-wizard",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-presentation-builder",
    "name": "Presentation Builder",
    "description": "Slide structure, content per slide, speaker notes, and narrative flow for presentations",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-presentation-builder",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-prometheus-alerting",
    "name": "Prometheus Alerting",
    "description": "Prometheus alerting rules and PagerDuty integration",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-prometheus-alerting",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-prometheus-queries",
    "name": "Prometheus Queries",
    "description": "PromQL query writing, metric exploration, alert rules",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-prometheus-queries",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-prompt-optimizer",
    "name": "Prompt Optimizer",
    "description": "Prompt engineering, A/B testing, performance benchmarking",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-prompt-optimizer",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-rag-builder",
    "name": "Rag Builder",
    "description": "RAG pipeline construction, vector store setup, retrieval optimization",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-rag-builder",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-react-flow-node-editor",
    "name": "React Flow Node Editor",
    "description": "Build interactive node-based flow layouts and React Flow canvas configurations.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-react-flow-node-editor",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-redteam-simulator",
    "name": "Redteam Simulator",
    "description": "Fuzz system inputs to test boundary safety against jailbreaks and injection vectors.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-redteam-simulator",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-remotion-video-compiler",
    "name": "Remotion Video Compiler",
    "description": "Compile programmatic videos and animations using Remotion scripts locally.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-remotion-video-compiler",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-research-synthesis",
    "name": "Research Synthesis",
    "description": "Gather, compare, and summarize evidence with citations and uncertainty tracking.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-research-synthesis",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-resume-coach",
    "name": "Resume Coach",
    "description": "Career coaching — resume optimization, interview prep, career path planning, cover letters",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-resume-coach",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-sanity-content-modeler",
    "name": "Sanity Content Modeler",
    "description": "Model CMS data schemas and compile structural queries in GROQ or GraphQL.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-sanity-content-modeler",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-screenshot-to-code",
    "name": "Screenshot To Code",
    "description": "Translate screenshots or UI layouts into clean, production-ready React or HTML components.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-screenshot-to-code",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-security-review",
    "name": "Security Review",
    "description": "Review code, configs, skills, channels, providers, and agent surfaces for security risks.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-security-review",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-seo-optimizer",
    "name": "Seo Optimizer",
    "description": "Search engine optimization — keyword strategy, on-page SEO, content structure, meta tags",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-seo-optimizer",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-shadcn-component-curator",
    "name": "Shadcn Component Curator",
    "description": "Create, extend, and integrate tailored shadcn UI components into target workspaces.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-shadcn-component-curator",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-slack-workflow",
    "name": "Slack Workflow",
    "description": "Slack workflow automation, slash commands, app configuration",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-slack-workflow",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-smart-home-iot",
    "name": "Smart Home Iot",
    "description": "Send commands to connected smart switches, IoT lights, or speaker bridges.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-smart-home-iot",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-social-media-analytics",
    "name": "Social Media Analytics",
    "description": "Social media analytics, engagement tracking, content performance",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-social-media-analytics",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-social-media-publisher",
    "name": "Social Media Publisher",
    "description": "Draft, format, and schedule multi-platform posts conforming to character limit rules.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-social-media-publisher",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-solana-developer",
    "name": "Solana Developer",
    "description": "Solana program dev with Anchor and SPL tokens",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-solana-developer",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-spark-optimizer",
    "name": "Spark Optimizer",
    "description": "Apache Spark job optimization and cluster tuning",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-spark-optimizer",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-speech-tts-generator",
    "name": "Speech Tts Generator",
    "description": "Generate voice outputs and audio files locally for voice channels.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-speech-tts-generator",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-sql-visualizer",
    "name": "Sql Visualizer",
    "description": "SQL query result visualization and chart generation",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-sql-visualizer",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-static-html-optimizer",
    "name": "Static Html Optimizer",
    "description": "Optimize static HTML pages for SEO, semantics, page speed, and asset minification.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-static-html-optimizer",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-static-security-audit",
    "name": "Static Security Audit",
    "description": "Perform static security reviews and check secrets leakage locally.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-static-security-audit",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-stock-analyzer",
    "name": "Stock Analyzer",
    "description": "Stock analysis, fundamentals, and technical indicators",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-stock-analyzer",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-stripe-integration",
    "name": "Stripe Integration",
    "description": "Scaffold payment intents, subscriptions, webhooks, and upgrade Stripe SDK integrations.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-stripe-integration",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-subagent-development",
    "name": "Subagent Development",
    "description": "Coordinate independent implementation tasks through registered Zavorth subagents and staged reviews.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-subagent-development",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-system-power-dnd",
    "name": "System Power Dnd",
    "description": "Adjust local operating system power modes, volume, and Do Not Disturb levels.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-system-power-dnd",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-task-inbox-triage",
    "name": "Task Inbox Triage",
    "description": "Triage and classify incoming chat channel messages into actionable tasks.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-task-inbox-triage",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-taskflow",
    "name": "Taskflow",
    "description": "Coordinate durable multi-step jobs with owner context, persisted state, waits, child tasks, and resumable receipts.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-taskflow",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-telegram-bot-manager",
    "name": "Telegram Bot Manager",
    "description": "Telegram bot management, inline keyboards, webhook setup",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-telegram-bot-manager",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-tensorrt-optimize",
    "name": "Tensorrt Optimize",
    "description": "TensorRT model optimization and inference acceleration",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-tensorrt-optimize",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-terraform-iac-architect",
    "name": "Terraform Iac Architect",
    "description": "Generate Terraform HCL, modularize infrastructure setups, and parse execution plans.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-terraform-iac-architect",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-terraform-modules",
    "name": "Terraform Modules",
    "description": "Terraform module dev, state, and drift detection",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-terraform-modules",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-theme-customizer",
    "name": "Theme Customizer",
    "description": "Generate chromatically balanced color palettes utilizing classic color theory models.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-theme-customizer",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-transaction-safe-finance",
    "name": "Transaction Safe Finance",
    "description": "Monitor, preview, simulate, and govern financial or transactional actions without unsafe live execution.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-transaction-safe-finance",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-trello-board",
    "name": "Trello Board",
    "description": "Trello board management, card operations, automation",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-trello-board",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-tunnel-cloudflare",
    "name": "Tunnel Cloudflare",
    "description": "Expose local preview environments securely using ephemeral Cloudflare tunnels.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-tunnel-cloudflare",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-unsloth-finetune",
    "name": "Unsloth Finetune",
    "description": "Unsloth fast LLM fine-tuning with LoRA/QLoRA",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-unsloth-finetune",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-video-editor",
    "name": "Video Editor",
    "description": "Video editing automation and effects processing",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-video-editor",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-video-intelligence",
    "name": "Video Intelligence",
    "description": "Extract slide contents, frame images, and metadata summaries from local video files.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-video-intelligence",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-vllm-inference",
    "name": "Vllm Inference",
    "description": "vLLM inference server management and model serving",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-vllm-inference",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-vulnerability-scanner",
    "name": "Vulnerability Scanner",
    "description": "CVE scanning, dependency audit, remediation prioritization",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-vulnerability-scanner",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-wandb-tracker",
    "name": "Wandb Tracker",
    "description": "Weights & Biases experiment tracking and logging",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-wandb-tracker",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-weather-location",
    "name": "Weather Location",
    "description": "Resolve geographic coordinates and fetch local climate forecasts.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-weather-location",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-web-artifacts-generator",
    "name": "Web Artifacts Generator",
    "description": "Scaffold and build static web applications, Vite presets, landing pages, and modules locally.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-web-artifacts-generator",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-web-feed-watcher",
    "name": "Web Feed Watcher",
    "description": "Track RSS updates, releases, and changelogs for software dependencies.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-web-feed-watcher",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-webhook-router",
    "name": "Webhook Router",
    "description": "Listen, verify, and route external webhooks to target automation queues.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-webhook-router",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-whatsapp-business",
    "name": "Whatsapp Business",
    "description": "WhatsApp Business API workflows and template management",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-whatsapp-business",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-wikipedia-deep-dive",
    "name": "Wikipedia Deep Dive",
    "description": "Wikipedia research, fact verification, knowledge graph building",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-wikipedia-deep-dive",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-workflow-designer",
    "name": "Workflow Designer",
    "description": "Process mapping, automation opportunities, SOP documentation, bottleneck analysis",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-workflow-designer",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-workspace-scope",
    "name": "Workspace Scope",
    "description": "Select, inspect, and enforce the local folder or no-folder chat scope used by Zavorth.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-workspace-scope",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-zapier-connector",
    "name": "Zapier Connector",
    "description": "Zapier workflow integration and trigger management",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-zapier-connector",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-zustand-store-coordinator",
    "name": "Zustand Store Coordinator",
    "description": "Write and coordinate Zustand stores, state slices, actions, and custom React hooks.",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-zustand-store-coordinator",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:requirements-analysis",
    "name": "Requirements Analysis",
    "description": "Use this skill when the user has a vague idea, poorly defined problem, specification request, functional product to design, acceptance criteria to write, or when objectives must be",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "requirements-analysis",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:system-design",
    "name": "System Design",
    "description": "Use this skill when the user asks for architecture, system design, component decomposition, integrations, data flows, scalability, technical trade-offs, or an architecture plan tha",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "system-design",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:workflow-orchestrator",
    "name": "Workflow Orchestrator",
    "description": "Use this skill when the user asks for multi-stage orchestration, combination of skills, execution plans, complex workflows, or a response that needs to coordinate study, research, ",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "workflow-orchestrator",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  },
  {
    "id": "skill:zavorth-bridge",
    "name": "Bridge",
    "description": "Use this skill when the user explicitly asks to act as ZavorthBridge, modify code files, run complex terminal commands, manage the computer remotely, or act as an autonomous develo",
    "installed": true,
    "author": "Zavorth",
    "section": "core",
    "filterGroup": "system",
    "brandIcon": "zavorth-bridge",
    "capabilities": [
      "Skill"
    ],
    "category": "skills"
  }
] as const;
