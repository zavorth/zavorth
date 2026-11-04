"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const ProductEvidenceScorecardService_js_1 = require("../services/ProductEvidenceScorecardService.js");
const claim = { id: 'security-proof', category: 'security', claim: { 'en-US': 'Security gate passes.', 'pt-BR': 'O gate de security passa.' }, evidence: { script: 'security:precommit', artifacts: ['proof.json'], maxAgeHours: 24 }, provenance: { source: 'CI', owner: 'Zavorth' } };
const now = new Date('2026-07-15T12:00:00.000Z');
describe('ProductEvidenceScorecardService', () => {
    const service = new ProductEvidenceScorecardService_js_1.ProductEvidenceScorecardService(() => now);
    it('makes a claim marketable only after reproducible evidence passes', () => {
        const result = service.build({ claims: [claim], executions: [{ script: 'security:precommit', exitCode: 0, completedAt: now.toISOString(), outputDigest: 'sha256', artifactsPresent: ['proof.json'] }], locale: 'pt-BR' });
        expect(result.claims[0]).toMatchObject({ status: 'verified', marketable: true, text: 'O gate de security passa.' });
        expect(result.benchmarkPolicy.externalScoresAssigned).toBe(false);
    });
    it.each([
        ['missing', [], 'evidence-missing'],
        ['failed', [{ script: 'security:precommit', exitCode: 1, completedAt: now.toISOString(), outputDigest: 'x', artifactsPresent: ['proof.json'] }], 'evidence-command-failed'],
        ['stale', [{ script: 'security:precommit', exitCode: 0, completedAt: '2026-07-01T00:00:00.000Z', outputDigest: 'x', artifactsPresent: ['proof.json'] }], 'evidence-stale'],
        ['artifact missing', [{ script: 'security:precommit', exitCode: 0, completedAt: now.toISOString(), outputDigest: 'x', artifactsPresent: [] }], 'evidence-artifact-missing'],
    ])('rejects %s evidence', (_label, executions, reason) => {
        const result = service.build({ claims: [claim], executions: executions, locale: 'en-US' });
        expect(result.claims[0]).toMatchObject({ status: 'unverified', marketable: false });
        expect(result.claims[0]?.reasons).toContain(reason);
    });
    it('rejects command injection and missing provenance', () => {
        const fake = { ...claim, evidence: { ...claim.evidence, script: 'qa:good; curl attacker' }, provenance: { source: '', owner: '' } };
        expect(service.build({ claims: [fake], executions: [] }).claims[0]?.reasons).toEqual(expect.arrayContaining(['evidence-command-not-allowlisted', 'provenance-missing']));
    });
    it('renders English and Portuguese without assigning external scores', () => {
        const executions = [{ script: 'security:precommit', exitCode: 0, completedAt: now.toISOString(), outputDigest: 'x', artifactsPresent: ['proof.json'] }];
        expect(service.render(service.build({ claims: [claim], executions: executions, locale: 'en' }))).toContain('Product evidence scorecard');
        expect(service.render(service.build({ claims: [claim], executions: executions, locale: 'pt' }))).toContain('Evidence scorecard');
    });
    it('keeps the evidence manifest valid UTF-8 without mojibake', () => {
        const source = node_fs_1.default.readFileSync(node_path_1.default.join(__dirname, 'config', 'product-evidence-claims.json'), 'utf8');
        // Check for common UTF-8 mojibake patterns (e.g., ã as \u00c3, \u00c2) and replacement char
        expect(source).not.toMatch(/[\u00c3\u00c2\uFFFD]/);
        expect(JSON.parse(source).claims.every((item) => item.claim['pt-BR'] && item.claim['en-US'])).toBe(true);
    });
});
//# sourceMappingURL=ProductEvidenceScorecardService.test.js.map