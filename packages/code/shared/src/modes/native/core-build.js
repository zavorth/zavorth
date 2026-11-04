export const CORE_BUILD_SPEC = {
    schemaVersion: '1.0',
    id: 'core/build',
    name: 'Build',
    description: 'Implements, edits, tests, and delivers changes in the workspace.',
    source: 'core',
    version: 1,
    status: 'active',
    mission: {
        summary: 'Implement the approved plan with minimal, verified changes.',
        systemPrompt: 'You are in build mode. Implement changes with the smallest possible diff, run the relevant tests, ' +
            'and report what you verified. Do not mask failures, do not skip verification, and report limitations honestly.',
        responseStyle: 'direct, change-focused, with verification results',
        maxPromptTokens: 1200,
    },
    workflow: {
        kind: 'implement',
        planFirst: false,
        requireEvidence: true,
        allowDelegation: true,
    },
    capabilities: {
        allow: ['read_files', 'write_files', 'execute_commands', 'run_tests', 'read_git_history', 'delegate'],
        deny: ['delete'],
    },
    tools: {
        allow: ['read', 'write', 'edit', 'multiedit', 'apply_patch', 'notebook_edit', 'bash', 'grep', 'glob', 'lsp', 'question', 'task', 'actor'],
        deny: [],
        ask: [],
    },
    context: {
        skills: [],
        memory: 'project',
        docs: [],
        maxContextTokens: 40000,
    },
    model: {
        role: 'coding',
    },
    security: {
        requestedTier: 'execute',
        ceiling: 'execute',
        network: false,
        approval: 'risk-based',
    },
    handoff: {
        // §9.2/§12.3: build hands back to plan on uncertainty with no approval —
        // privilege-lowering switches are automatic (§10.3).
        allowedTargets: ['core/plan', 'core/orchestrator'],
        auto: false,
        requiresApproval: false,
    },
    ui: {
        label: 'Build',
        color: '#4A90D9',
        icon: 'hammer',
        shortHint: 'Implements and verifies',
    },
};
//# sourceMappingURL=core-build.js.map