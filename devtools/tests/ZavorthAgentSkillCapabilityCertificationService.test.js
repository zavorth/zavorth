"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const fs_1 = __importDefault(require("fs"));
const os_1 = __importDefault(require("os"));
const path_1 = __importDefault(require("path"));
const ZavorthAgentSkillCapabilityCertificationService_js_1 = require("../services/ZavorthAgentSkillCapabilityCertificationService.js");
describe('ZavorthAgentSkillCapabilityCertificationService Certification matrix', () => {
    it('certifies subagent and skill capability through safe mocked flows', async () => {
        const fixture = createFixture();
        try {
            const snapshot = await new ZavorthAgentSkillCapabilityCertificationService_js_1.ZavorthAgentSkillCapabilityCertificationService({
                now: () => new Date('2026-05-10T14:30:00.000Z'),
                subagentRuntime: {
                    execute: async () => ({
                        status: 'completed',
                        runId: 'mock-run',
                        summary: { liveRuns: 1 },
                    }),
                },
                naturalRouter: {
                    plan: async (planInput) => ({
                        status: 'ready',
                        action: planInput.text.includes('ask one agent') ? 'subagents.spawn' : 'skills.use',
                        confidence: 0.95,
                        primaryAction: planInput.text.includes('ask one agent') ? 'spawn_subagents' : 'use_skill',
                        surfaceCommands: Array(10).fill({ command: '/cmd', description: 'test' }),
                        execution: {
                            subagentRuntime: {
                                summary: { liveRuns: 1 },
                            },
                        },
                    }),
                },
            }).buildSnapshot({
                sources: [{ sourcePath: fixture.source }],
            });
            expect(snapshot.status).toBe('passed');
            expect(snapshot.summary.safeMocksUsed).toBe(true);
            expect(snapshot.summary.workspaceMutationPerformed).toBe(false);
            expect(snapshot.matrix.map((entry) => entry.id)).toEqual(expect.arrayContaining([
                'explicit_spawn',
                'natural_skills',
                'large_absorption',
                'policy_broker_everywhere',
            ]));
            expect(snapshot.matrix.every((entry) => entry.status === 'passed')).toBe(true);
        }
        finally {
            fs_1.default.rmSync(fixture.root, { recursive: true, force: true });
        }
    });
});
function createFixture() {
    const root = fs_1.default.mkdtempSync(path_1.default.join(os_1.default.tmpdir(), 'zavorth-agent-skill-capability-test-'));
    const source = path_1.default.join(root, 'source');
    const skill = path_1.default.join(source, 'safe-capability-skill');
    fs_1.default.mkdirSync(path_1.default.join(skill, 'references'), { recursive: true });
    fs_1.default.writeFileSync(path_1.default.join(skill, 'SKILL.md'), [
        '---',
        'name: safe-capability-skill',
        'description: Safe capability fixture skill.',
        'license: MIT',
        '---',
        '',
        '# Safe Capability Skill',
        '',
        'Summarize local notes.',
    ].join('\n'), 'utf8');
    fs_1.default.writeFileSync(path_1.default.join(skill, 'references', 'notes.md'), '# Notes\n\nCapability fixture.\n', 'utf8');
    return { root, source };
}
//# sourceMappingURL=ZavorthAgentSkillCapabilityCertificationService.test.js.map