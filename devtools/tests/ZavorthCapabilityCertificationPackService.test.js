"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const globals_1 = require("@jest/globals");
const ZavorthCapabilityCertificationPackService_js_1 = require("../services/ZavorthCapabilityCertificationPackService.js");
const asPartial = ((input) => input);
(0, globals_1.describe)('ZavorthCapabilityCertificationPackService', () => {
    (0, globals_1.it)('builds a complete certification snapshot across providers, channels, backends, skills and dashboard', async () => {
        const snapshot = await new ZavorthCapabilityCertificationPackService_js_1.ZavorthCapabilityCertificationPackService({
            now: () => new Date('2026-05-18T12:00:00.000Z'),
        }).buildSnapshot();
        (0, globals_1.expect)(snapshot.contractVersion).toBe('zavorth-capability-certification-pack/1');
        (0, globals_1.expect)(snapshot.surface).toBe('capability-certification-pack');
        (0, globals_1.expect)(snapshot.providerCertification.missingRoutes).toEqual([]);
        (0, globals_1.expect)(snapshot.providerCertification.routeCount).toBeGreaterThanOrEqual(80);
        (0, globals_1.expect)(snapshot.gatewayMatrix.channels.map((channel) => channel.id)).toEqual(globals_1.expect.arrayContaining([
            'telegram',
            'discord',
            'slack',
            'whatsapp',
            'signal',
            'email',
        ]));
        (0, globals_1.expect)(snapshot.executionBackends.entries.map((backend) => backend.id)).toEqual(globals_1.expect.arrayContaining([
            'local-supervised',
            'docker',
            'wsl',
            'ssh',
            'vercel-sandbox',
            'daytona',
            'generic-container',
        ]));
        (0, globals_1.expect)(snapshot.skillEcosystem.nativeCategories).toHaveLength(10);
        (0, globals_1.expect)(snapshot.safety).toEqual(globals_1.expect.objectContaining({
            noLiveProviderClaimWithoutProof: true,
            noSkillMutationWithoutApproval: true,
            noExternalBackendLiveWithoutExplicitConfig: true,
            noZavorthControlStyleFork: true,
        }));
    });
    (0, globals_1.it)('keeps configurable channels and backends explicit instead of claiming live status', async () => {
        const snapshot = await new ZavorthCapabilityCertificationPackService_js_1.ZavorthCapabilityCertificationPackService({
            env: {},
            now: () => new Date('2026-05-18T12:00:00.000Z'),
        }).buildSnapshot();
        (0, globals_1.expect)(snapshot.gatewayMatrix.channels.find((channel) => channel.id === 'slack')?.status).toBe('configurable');
        (0, globals_1.expect)(snapshot.executionBackends.entries.find((backend) => backend.id === 'ssh')?.status).toBe('not-configured');
        (0, globals_1.expect)(snapshot.executionBackends.entries.every((backend) => backend.liveByDefault === false)).toBe(true);
    });
    (0, globals_1.it)('blocks configured identity reference leaks', async () => {
        const files = new Map([
            ['C:/fixture/src/clean.ts', 'const model = "zavorth-default-model";'],
            ['C:/fixture/src/leak.ts', `const ref = "${['legacy', 'agent', 'reference'].join('-')}";`],
            ['C:/fixture/scripts', null],
            ['C:/fixture/tests', null],
            ['C:/fixture/package.json', '{}'],
        ]);
        const dirs = new Map([
            ['C:/fixture/src', ['clean.ts', 'leak.ts']],
            ['C:/fixture/scripts', []],
            ['C:/fixture/tests', []],
        ]);
        const service = new ZavorthCapabilityCertificationPackService_js_1.ZavorthCapabilityCertificationPackService({
            projectRoot: 'C:/fixture',
            now: () => new Date('2026-05-18T12:00:00.000Z'),
            maturity: asPartial({
                buildSnapshot: () => ({
                    status: 'needs-attention',
                    distinctions: { identityScanClean: true },
                }),
            }),
            existsSync: asPartial(((target) => files.has(normalize(target)) || dirs.has(normalize(target)))),
            readFileSync: asPartial(((target) => files.get(normalize(target)) || '')),
            readdirSync: asPartial(((target) => dirs.get(normalize(target)) || [])),
            statSync: asPartial(((target) => ({
                isDirectory: () => dirs.has(normalize(target)),
            }))),
        });
        const snapshot = await service.buildSnapshot();
        (0, globals_1.expect)(snapshot.summary.conceptualExternalReferenceLeaks).toBe(1);
        (0, globals_1.expect)(snapshot.safety.noConceptualExternalReferences).toBe(false);
        (0, globals_1.expect)(snapshot.stages.find((stage) => stage.id === 'freeze-baseline')?.status).toBe('blocked');
    });
});
function normalize(value) {
    return value.replace(/\\/g, '/');
}
//# sourceMappingURL=ZavorthCapabilityCertificationPackService.test.js.map