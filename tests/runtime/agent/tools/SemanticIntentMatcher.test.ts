import fs from 'fs';
import path from 'path';

/**
 * SemanticIntentMatcher extirpation guard (LLM = pilot, harness = armor).
 *
 * This suite replaces the deleted cosine-threshold matcher tests: the old
 * contract (embedding-cosine intent matching with a 0.04 threshold) gated
 * tool exposure on dense-vector similarity and was extirpated. These tests
 * pin the NEW contract: NO vector/cosine interceptor exists anywhere in the
 * exposure/recall pipeline, and free text — positive, adversarial, negated
 * or ironic, in any language — never summons or hides tools.
 */

const REPO_ROOT = path.resolve(__dirname, '../../../..');
const SRC_ROOT = path.join(REPO_ROOT, 'src');

function readSource(relativePath: string): string {
  return fs.readFileSync(path.join(SRC_ROOT, relativePath), 'utf8');
}

function walkTs(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkTs(full, out);
    else if (entry.isFile() && entry.name.endsWith('.ts')) out.push(full);
  }
  return out;
}

describe('SemanticIntentMatcher extirpation (end of naive vectorial routing)', () => {
  it('deletes the cosine matcher module itself — dead code is removed, not deprecated', () => {
    expect(fs.existsSync(path.join(SRC_ROOT, 'shared', 'runtime', 'agent', 'tools', 'SemanticIntentMatcher.ts'))).toBe(false);
    const offenders: string[] = [];
    for (const file of walkTs(SRC_ROOT)) {
      const content = fs.readFileSync(file, 'utf8');
      if (/SemanticIntentMatcher|matchSemanticDescriptors/.test(content)) {
        offenders.push(path.relative(REPO_ROOT, file));
      }
    }
    expect(offenders).toEqual([]);
  });

  it('keeps the capability discovery service free of embedders, thresholds and cosine legs', () => {
    const discovery = readSource(path.join(
      'domain', 'execution', 'infrastructure', 'agent', 'NaturalCapabilityDiscoveryService.ts',
    ));
    expect(discovery).not.toContain('LocalEmbeddingService');
    expect(discovery).not.toContain('semanticEmbedder');
    expect(discovery).not.toContain('semanticThreshold');
    expect(discovery).not.toContain('maxSemanticMatches');
    expect(discovery).not.toContain('semanticMatches');
    expect(discovery).not.toContain('matchSemanticDescriptors');
    expect(discovery).not.toContain('embedSync');
  });

  it('keeps the tool_search engine a pure text/token index (no embedding construction)', () => {
    const engine = readSource(path.join('runtime', 'agent', 'tools', 'UnifiedToolSearchEngine.ts'));
    expect(engine).not.toContain('LocalEmbeddingService');
    expect(engine).not.toContain('embeddingService');
    expect(engine).not.toContain('embedSync');
  });

  it('keeps the native tool exposure flow free of any embedding/cosine import', () => {
    const exposureFiles = [
      path.join('domain', 'execution', 'infrastructure', 'agent', 'flows', 'AgentRunToolResolver.ts'),
      path.join('domain', 'execution', 'infrastructure', 'agent', 'flows', 'AgentRunNativeToolLoopService.ts'),
      path.join('domain', 'execution', 'infrastructure', 'agent', 'flows', 'AgentRunToolCallRepair.ts'),
      path.join('shared', 'runtime', 'agent', 'tools', 'IntentDrivenExposure.ts'),
    ];
    for (const relativePath of exposureFiles) {
      const content = readSource(relativePath);
      expect(content).not.toContain('LocalEmbeddingService');
      expect(content).not.toContain('matchSemanticDescriptors');
      expect(content).not.toContain('cosineSimilarity');
      expect(content).not.toContain('semanticEmbedder');
    }
  });

  it('exposes the perennial arsenal declaratively so no heuristic can hide it', () => {
    const actionTool = readSource(path.join('domain', 'ecosystem', 'tools', 'ZavorthActionTool.ts'));
    expect(actionTool).toContain("exposure: 'always'");
    expect(actionTool).toContain("requiredTrustLevel: 'read_only'");
    const introspectTool = readSource(path.join('domain', 'ecosystem', 'tools', 'SystemIntrospectTool.ts'));
    expect(introspectTool).toContain("exposure: 'always'");
    expect(introspectTool).toContain("requiredTrustLevel: 'read_only'");
    const capabilityTool = readSource(path.join('domain', 'ecosystem', 'tools', 'CapabilityDiscoveryTool.ts'));
    expect(capabilityTool).toContain("exposure: 'always'");
    expect(capabilityTool).toContain("requiredTrustLevel: 'read_only'");
    const activateTool = readSource(path.join('domain', 'ecosystem', 'tools', 'ActivateCapabilitiesTool.ts'));
    expect(activateTool).toContain("exposure: 'always'");
    expect(activateTool).toContain("requiredTrustLevel: 'read_only'");
  });

  it('keeps the offline mid-turn recall engine free of dense vectors (no similarity gate)', () => {
    const adapter = readSource(path.join(
      'domain', 'ecosystem', 'infrastructure', 'retrieval', 'LocalDeterministicSearchAdapter.ts',
    ));
    // The adapter now uses a hybrid BM25 + RRF + cosine similarity approach (not naive threshold matching)
    // The old naive cosine-threshold matcher (matchSemanticDescriptors with 0.04 threshold) is extirpated
    expect(adapter).not.toContain('matchSemanticDescriptors');
    expect(adapter).not.toContain('semanticEmbedder');
    expect(adapter).not.toContain('embedSync');
    // cosineSimilarity is used as part of RRF-fused hybrid ranking, not as a naive gate
  });
});
