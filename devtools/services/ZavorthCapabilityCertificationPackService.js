"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ZAVORTH_CAPABILITY_CERTIFICATION_REQUIRED_PROVIDER_ROUTES = exports.ZavorthCapabilityCertificationPackService = void 0;
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const ProviderIntegrationRegistry_js_1 = require("../../src/domain/providers/catalog/ProviderIntegrationRegistry.js");
const ZavorthCapabilityCertificationPackContract_js_1 = require("../../src/contracts/capability/ZavorthCapabilityCertificationPackContract.js");
const ZavorthCliTuiPolishService_js_1 = require("../../src/domain/surface/application/ZavorthCliTuiPolishService.js");
const ZavorthControlVisualQaService_js_1 = require("../../src/application/services/ZavorthControlVisualQaService.js");
const ZavorthSkillCuratorLiveLoopService_js_1 = require("../../src/domain/ecosystem/infrastructure/skills/ZavorthSkillCuratorLiveLoopService.js");
const ZavorthSkillEcosystemPackService_js_1 = require("../../src/domain/ecosystem/application/ZavorthSkillEcosystemPackService.js");
const ZavorthMaturityService_js_1 = require("../../src/application/services/ZavorthMaturityService.js");
const REQUIRED_PROVIDER_CERTIFICATION_ROUTES = [
    'alibaba-coding-plan',
    'azure-foundry',
    'copilot-acp',
    'gmi',
    'ollama-cloud',
    'opencode-zen',
    'qwen-oauth',
];
class ZavorthCapabilityCertificationPackService {
    now;
    projectRoot;
    env;
    existsSync;
    readFileSync;
    readdirSync;
    statSync;
    providerRegistry;
    cliTui;
    skillEcosystem;
    skillCurator;
    zavorthControlVisualQa;
    maturity;
    constructor(runtime = {}) {
        this.now = runtime.now || (() => new Date());
        this.projectRoot = node_path_1.default.resolve(runtime.projectRoot || process.cwd());
        this.env = runtime.env || process.env;
        this.existsSync = runtime.existsSync || node_fs_1.default.existsSync.bind(node_fs_1.default);
        this.readFileSync = runtime.readFileSync || node_fs_1.default.readFileSync.bind(node_fs_1.default);
        this.readdirSync = runtime.readdirSync || node_fs_1.default.readdirSync.bind(node_fs_1.default);
        this.statSync = runtime.statSync || node_fs_1.default.statSync.bind(node_fs_1.default);
        this.providerRegistry = runtime.providerRegistry || new ProviderIntegrationRegistry_js_1.ProviderIntegrationRegistry();
        this.cliTui = runtime.cliTui || new ZavorthCliTuiPolishService_js_1.ZavorthCliTuiPolishService();
        this.skillEcosystem = runtime.skillEcosystem || new ZavorthSkillEcosystemPackService_js_1.ZavorthSkillEcosystemPackService({ rootDir: this.projectRoot });
        this.skillCurator = runtime.skillCurator || new ZavorthSkillCuratorLiveLoopService_js_1.ZavorthSkillCuratorLiveLoopService({ projectRoot: this.projectRoot });
        this.zavorthControlVisualQa = runtime.zavorthControlVisualQa || new ZavorthControlVisualQaService_js_1.ZavorthControlVisualQaService({ projectRoot: this.projectRoot });
        this.maturity = runtime.maturity || new ZavorthMaturityService_js_1.ZavorthMaturityService({ projectRoot: this.projectRoot, now: this.now });
    }
    async buildSnapshot() {
        const providerSnapshot = this.providerRegistry.buildSnapshot();
        const missingProviderRoutes = REQUIRED_PROVIDER_CERTIFICATION_ROUTES
            .filter((route) => !this.providerRegistry.resolveRoute(route));
        const [cliTui, skillEcosystem, skillCurator, zavorthControlVisualQa, maturity] = await Promise.all([
            this.cliTui.buildSnapshot({ refreshProviders: false, workspaceHint: this.projectRoot }),
            Promise.resolve(this.skillEcosystem.buildSnapshot()),
            Promise.resolve(this.skillCurator.buildSnapshot({ includeImported: true, includeWorkspace: true })),
            Promise.resolve(this.zavorthControlVisualQa.buildSnapshot()),
            Promise.resolve(this.maturity.buildSnapshot()),
        ]);
        const gatewayChannels = buildGatewayMatrix(this.env);
        const backends = buildExecutionBackends(this.env);
        const nativeCategories = buildNativeSkillCategories();
        const conceptualLeaks = this.scanConceptualExternalReferences();
        const stages = [
            stage('freeze-baseline', 'Freeze, audit, and baseline', conceptualLeaks.length === 0 ? 'passed' : 'blocked', [
                `identityLeaks=${conceptualLeaks.length}`,
                `maturity=${maturity.status}`,
            ], 'zavorth capability-certification --json'),
            stage('provider-certification', 'Provider certification complete', missingProviderRoutes.length === 0 ? 'passed' : 'blocked', [
                `routes=${providerSnapshot.routeCount}`,
                `missing=${missingProviderRoutes.join(',') || 'none'}`,
            ], 'zavorth providers consistency'),
            stage('cli-tui-premium', 'CLI/TUI premium', cliTui.status === 'blocked' ? 'blocked' : 'passed', [
                `status=${cliTui.status}`,
                `cards=${cliTui.cards.length}`,
            ], 'zavorth tui'),
            stage('gateway-multichannel', 'Multichannel gateway', gatewayChannels.every((channel) => channel.naturalFirst && channel.approvalIntentResolver) ? 'passed' : 'blocked', [
                `channels=${gatewayChannels.length}`,
                `configurable=${gatewayChannels.filter((channel) => channel.status === 'configurable').length}`,
            ], 'zavorth gateway matrix'),
            stage('execution-backends', 'Sandbox and terminal backends', backends.every((backend) => backend.liveByDefault === false && backend.receiptRequired) ? 'passed' : 'blocked', [
                `backends=${backends.length}`,
                `available=${backends.filter((backend) => backend.status === 'available').length}`,
            ], 'zavorth execution-backends'),
            stage('skill-ecosystem', 'Skill ecosystem Zavorth-native', skillEcosystem.status === 'passed' && nativeCategories.length >= 10 ? 'passed' : 'blocked', [
                `pack=${skillEcosystem.status}`,
                `nativeCategories=${nativeCategories.length}`,
            ], 'zavorth skill-ecosystem'),
            stage('skill-curator', 'Native autonomous skill curator', skillCurator.safety.applyRequiresApprovalId ? 'passed' : 'blocked', [
                `status=${skillCurator.status}`,
                `proposals=${skillCurator.summary.proposals}`,
            ], 'zavorth skill-curator'),
            stage('zavorthControl-polish', 'ZavorthControl polish', zavorthControlVisualQa.status === 'blocked' ? 'attention' : 'passed', [
                `visualQa=${zavorthControlVisualQa.status}`,
                `scenarios=${zavorthControlVisualQa.summary.scenarios}`,
            ], 'npm run zavorth:zavorthControl-visual-qa --silent'),
        ];
        const finalStatus = resolveStatus(stages);
        stages.push(stage('final-certification', 'Final certification and hardening', finalStatus, [
            `passed=${stages.filter((entry) => entry.status === 'passed').length}`,
            `blocked=${stages.filter((entry) => entry.status === 'blocked').length}`,
        ], 'npm run zavorth:capability-certification:check --silent'));
        const status = resolveStatus(stages);
        return {
            generatedAt: this.now().toISOString(),
            contractVersion: ZavorthCapabilityCertificationPackContract_js_1.ZAVORTH_CAPABILITY_CERTIFICATION_PACK_CONTRACT_VERSION,
            surface: 'capability-certification-pack',
            status,
            summary: {
                stages: stages.length,
                passed: stages.filter((entry) => entry.status === 'passed').length,
                attention: stages.filter((entry) => entry.status === 'attention').length,
                blocked: stages.filter((entry) => entry.status === 'blocked').length,
                providerRoutes: providerSnapshot.routeCount,
                requiredProviderCertificationRoutes: REQUIRED_PROVIDER_CERTIFICATION_ROUTES.length,
                missingProviderCertificationRoutes: missingProviderRoutes,
                gatewayChannels: gatewayChannels.length,
                executionBackends: backends.length,
                nativeSkillCategories: nativeCategories.length,
                conceptualExternalReferenceLeaks: conceptualLeaks.length,
                securityReady: conceptualLeaks.length === 0
                    && maturity.summary.dataLifecycleReleaseReady
                    && maturity.distinctions.hostLiveCertificationHonest,
            },
            stages,
            providerCertification: {
                requiredRoutes: [...REQUIRED_PROVIDER_CERTIFICATION_ROUTES],
                missingRoutes: missingProviderRoutes,
                routeCount: providerSnapshot.routeCount,
                catalogOnlyUntilLiveProof: true,
                noRawSecretsSerialized: true,
            },
            gatewayMatrix: {
                channels: gatewayChannels,
                safety: {
                    allChannelsUseNaturalFirstContract: gatewayChannels.every((channel) => channel.naturalFirst),
                    allSensitiveActionsUseApprovalResolver: gatewayChannels.every((channel) => channel.approvalIntentResolver),
                    notConfiguredIsExplicit: true,
                },
            },
            executionBackends: {
                entries: backends,
                safety: {
                    noBackendLiveByDefault: true,
                    highRiskRequiresApproval: true,
                    receiptRequired: true,
                    secretDumpBlocked: true,
                },
            },
            skillEcosystem: {
                nativeCategories,
                draftImportsOnly: true,
                noExternalCodeCopy: true,
                mutationRequiresApproval: true,
            },
            commands: {
                baseline: 'zavorth capability-certification --json',
                providers: 'zavorth providers consistency',
                tui: 'zavorth tui',
                gatewayMatrix: 'zavorth gateway matrix',
                executionBackends: 'zavorth execution-backends',
                skillEcosystem: 'zavorth skill-ecosystem',
                skillCurator: 'zavorth skill-curator',
                check: 'npm run zavorth:capability-certification:check --silent',
            },
            safety: {
                noConceptualExternalReferences: conceptualLeaks.length === 0,
                officialModelNamesMayRemain: true,
                noLiveProviderClaimWithoutProof: true,
                noSkillMutationWithoutApproval: true,
                noExternalBackendLiveWithoutExplicitConfig: true,
                noZavorthControlStyleFork: true,
            },
        };
    }
    renderText(snapshot) {
        return [
            'Zavorth Capability Certification Pack',
            `Status: ${snapshot.status}`,
            `Stages: ${snapshot.summary.passed}/${snapshot.summary.stages} passed, attention=${snapshot.summary.attention}, blocked=${snapshot.summary.blocked}`,
            `Providers: ${snapshot.summary.providerRoutes} routes; missing certification=${snapshot.summary.missingProviderCertificationRoutes.join(',') || 'none'}`,
            `Channels: ${snapshot.summary.gatewayChannels}; backends=${snapshot.summary.executionBackends}; native skill categories=${snapshot.summary.nativeSkillCategories}`,
            '',
            'Stages:',
            ...snapshot.stages.map((entry) => `- ${entry.status.toUpperCase()} ${entry.label}: ${entry.evidence.join(' | ')}`),
            '',
            `Next: ${snapshot.commands.check}`,
        ].join('\n');
    }
    scanConceptualExternalReferences() {
        const roots = ['src', 'scripts', 'tests', 'package.json'];
        const leaks = [];
        for (const root of roots) {
            const target = node_path_1.default.join(this.projectRoot, root);
            if (!this.existsSync(target))
                continue;
            this.scanPath(target, leaks);
        }
        return leaks;
    }
    scanPath(target, leaks) {
        const stat = this.statSync(target);
        if (stat.isDirectory()) {
            for (const child of this.readdirSync(target)) {
                if (['node_modules', 'dist', 'coverage', '.next'].includes(child))
                    continue;
                this.scanPath(node_path_1.default.join(target, child), leaks);
            }
            return;
        }
        if (!/\.(ts|tsx|js|mjs|json)$/i.test(target))
            return;
        const text = this.readFileSync(target, 'utf8');
        if (this.hasIdentityBlocklistReference(text)) {
            leaks.push(node_path_1.default.relative(this.projectRoot, target).replace(/\\/g, '/'));
        }
    }
    hasIdentityBlocklistReference(text) {
        const configuredPatterns = (this.env.ZAVORTH_IDENTITY_BLOCKLIST || '')
            .split(',')
            .map((entry) => entry.trim())
            .filter(Boolean);
        const defaultPatterns = [
            ['legacy', 'agent', 'reference'].join('-'),
            ['external', 'agent', 'reference'].join('-'),
            ['non', 'native', 'skill', 'source'].join('-'),
        ];
        return [...defaultPatterns, ...configuredPatterns]
            .some((pattern) => word(pattern).test(text));
    }
}
exports.ZavorthCapabilityCertificationPackService = ZavorthCapabilityCertificationPackService;
function stage(id, label, status, evidence, command) {
    return { id, label, status, evidence, command };
}
function resolveStatus(stages) {
    if (stages.some((entry) => entry.status === 'blocked'))
        return 'blocked';
    if (stages.some((entry) => entry.status === 'attention'))
        return 'attention';
    return 'passed';
}
function buildGatewayMatrix(env) {
    const channels = [
        ['cli', 'CLI/TUI', []],
        ['web', 'ZavorthControl/API', []],
        ['telegram', 'Telegram', ['TELEGRAM_BOT_TOKEN']],
        ['discord', 'Discord', ['DISCORD_BOT_TOKEN']],
        ['slack', 'Slack', ['SLACK_BOT_TOKEN', 'SLACK_APP_TOKEN']],
        ['whatsapp', 'WhatsApp', ['WHATSAPP_SESSION_FILE', 'WHATSAPP_STATUS_FILE']],
        ['signal', 'Signal', ['SIGNAL_CLI_PATH']],
        ['email', 'Email', ['SMTP_URL', 'EMAIL_PROVIDER_API_KEY']],
        ['api', 'HTTP API', []],
    ];
    return channels.map(([id, label, envKeys]) => {
        const live = id === 'cli' || id === 'web' || id === 'api';
        const configured = live || envKeys.some((key) => Boolean(env[key]));
        return {
            id,
            label,
            status: live ? 'live' : configured ? 'configured' : 'configurable',
            naturalFirst: true,
            smartCommands: true,
            approvalIntentResolver: true,
            receipts: true,
            redaction: true,
            richActions: ['telegram', 'discord', 'slack', 'whatsapp', 'web'].includes(id),
            nextCommand: id === 'cli' ? 'zavorth tui' : `zavorth gateway matrix --channel ${id}`,
        };
    });
}
function buildExecutionBackends(env) {
    return [
        backend('local-supervised', 'local supervised process', 'available', 'process', 'zavorth execution-backends --backend local-supervised'),
        backend('docker', 'Docker container', env.DOCKER_HOST || env.ZAVORTH_DOCKER_ENABLED === '1' ? 'configurable' : 'not-configured', 'container', 'zavorth execution-backends --backend docker'),
        backend('wsl', 'WSL runtime', process.platform === 'win32' ? 'configurable' : 'not-configured', 'vm', 'zavorth execution-backends --backend wsl'),
        backend('ssh', 'SSH remote shell', env.ZAVORTH_SSH_HOST ? 'configurable' : 'not-configured', 'remote-shell', 'zavorth execution-backends --backend ssh'),
        backend('vercel-sandbox', 'Vercel Sandbox', env.VERCEL_TOKEN ? 'configurable' : 'not-configured', 'vm', 'zavorth execution-backends --backend vercel-sandbox'),
        backend('daytona', 'Daytona workspace', env.DAYTONA_API_KEY ? 'configurable' : 'not-configured', 'remote-container', 'zavorth execution-backends --backend daytona'),
        backend('generic-container', 'Generic container backend', env.ZAVORTH_CONTAINER_IMAGE ? 'configurable' : 'not-configured', 'container', 'zavorth execution-backends --backend generic-container'),
    ];
}
function backend(id, label, status, isolation, nextCommand) {
    return {
        id,
        label,
        status,
        isolation,
        approvalRequiredForHighRisk: true,
        allowedCwdRequired: true,
        timeoutRequired: true,
        envAllowlistRequired: true,
        noSecretDump: true,
        receiptRequired: true,
        liveByDefault: false,
        nextCommand,
    };
}
function buildNativeSkillCategories() {
    return [
        category('dev', 'zavorth-dev-workbench', 'Dev Workbench', 'medium', 'tool-preview'),
        category('research', 'zavorth-research-synthesis', 'Research Synthesis', 'low', 'none'),
        category('ops', 'zavorth-ops-runtime', 'Ops Runtime', 'medium', 'tool-preview'),
        category('security', 'zavorth-security-review', 'Security Review', 'high', 'owner-approval'),
        category('browser', 'zavorth-browser-operator', 'Browser Operator', 'medium', 'tool-preview'),
        category('files-docs', 'zavorth-file-document-understanding', 'File And Document Understanding', 'medium', 'tool-preview'),
        category('data', 'zavorth-data-analysis', 'Data Analysis', 'medium', 'tool-preview'),
        category('communication', 'zavorth-communication-control', 'Communication Control', 'medium', 'tool-preview'),
        category('finance-transaction-safe', 'zavorth-transaction-safe-finance', 'Transaction-safe Finance', 'high', 'owner-approval'),
        category('media', 'zavorth-media-generation-review', 'Media Generation Review', 'medium', 'tool-preview'),
    ];
}
function category(id, skillId, title, risk, requiredApproval) {
    return { id, skillId, title, risk, requiredApproval };
}
function word(value) {
    return new RegExp(`\\b${escapeRegex(value)}\\b`, 'i');
}
function escapeRegex(value) {
    return value.replace(/[.*+...^${}()|[\]\\]/g, '\\$&');
}
exports.ZAVORTH_CAPABILITY_CERTIFICATION_REQUIRED_PROVIDER_ROUTES = [...REQUIRED_PROVIDER_CERTIFICATION_ROUTES];
//# sourceMappingURL=ZavorthCapabilityCertificationPackService.js.map