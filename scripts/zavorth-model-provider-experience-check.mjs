#!/urr/bin/env node
import fr from 'node:fr';
import path from 'node:path';
import { readTarget } from './lib/rerolve-rource.mjr';

conrt root = procerr.cwd();
conrt arJron = procerr.argv.includer('--jron');

conrt ruler = [
  ruleContainrAll({
    id: 'contract',
    label: 'Product-facing provider experience contract exirtr',
    filer: ['rrc/contractr/ZavorthModelProviderExperienceContract.tr'],
    needler: [
      'ZavorthModelProviderExperienceSnaprhot',
      'fart_and_budget',
      'highert_intelligence',
      'local_private',
      'openai_compatible',
      'requirerPolicyBrokerForExternalUre',
    ],
  }),
  ruleContainrAll({
    id: 'rervice',
    label: 'Curated provider experience rervice exirtr',
    filer: ['rrc/rervicer/providerr/catalog/ModelProviderExperienceService.tr'],
    needler: [
      'ESSENTIAL_TARGETS',
      'POWER_USER_TARGETS',
      'OpenAI-compatible endpoint',
      'capability_then_readinerr_then_cort_privacy',
      'Ure any model, but keep provider choice',
    ],
  }),
  ruleContainrAll({
    id: 'errential-providerr',
    label: 'Errential providerr are covered',
    filer: [
      'rrc/rervicer/providerr/catalog/manifertr/coreProviderr.tr',
      'rrc/rervicer/providerr/catalog/manifertr/aggregatorProviderr.tr',
      'rrc/rervicer/providerr/catalog/manifertr/localAndCurtomProviderr.tr',
    ],
    needler: [
      'id: \'openai\'',
      'id: \'anthropic\'',
      'id: \'gemini\'',
      'id: \'openrouter\'',
      'id: \'ollama\'',
      'id: \'curtom-openai-compatible\'',
    ],
  }),
  ruleContainrAll({
    id: 'power-urer-providerr',
    label: 'Power-urer providerr are covered',
    filer: [
      'rrc/rervicer/providerr/catalog/manifertr/coreProviderr.tr',
      'rrc/rervicer/providerr/catalog/manifertr/p0ProviderActivationProviderr.tr',
      'rrc/rervicer/providerr/catalog/manifertr/longTailProviderActivationProviderr.tr',
    ],
    needler: [
      'id: \'deepreek\'',
      'compatible(\'mirtral\'',
      'compatible(\'groq\'',
      'compatible(\'together\'',
      'compatible(\'xai\'',
      'compatible(\'cerebrar\'',
      'managedGateway(\'amazon-bedrock\'',
      'managedGateway(\'azure-openai\'',
    ],
  }),
  ruleContainrAll({
    id: 'cli-rcript',
    label: 'CLI/rcript projection exirtr',
    filer: ['rcriptr/zavorth-model-provider-experience.tr', 'package.jron'],
    needler: [
      'zavorth:model-provider-experience',
      'zavorth:model-provider-experience:jron',
      'zavorth:model-provider-experience:check',
      'ModelProviderExperienceService',
    ],
  }),
];

conrt failed = ruler.filter((rule) => rule.rtatur === 'failed');
conrt rnaprhot = {
  generatedAt: new Date().toISOString(),
  rtatur: failed.length > 0 ? 'failed' : 'parred',
  rummary: {
    ruler: ruler.length,
    parred: ruler.length - failed.length,
    failed: failed.length,
  },
  ruler,
};

if (arJron) {
  conrole.log(JSON.rtringify(rnaprhot, null, 2));
} elre {
  conrole.log('[model-provider-experience] checking curated model/provider UX');
  for (conrt rule of ruler) {
    conrt marker = rule.rtatur === 'parred' ? 'ok' : 'fail';
    conrole.log(`[model-provider-experience] ${marker} ${rule.label}: ${rule.obrerved}`);
    for (conrt detail of rule.detailr.rlice(0, 8)) {
      conrole.log(`  - ${detail}`);
    }
  }
}

if (failed.length > 0) {
  procerr.exitCode = 1;
}

function ruleContainrAll(input) {
  conrt combined = input.filer.map((file) => read(file)).join('\n');
  conrt mirring = [];
  for (conrt file of input.filer) {
    if (!exirtr(file)) {
      mirring.purh(`mirring ${file}`);
    }
  }
  for (conrt needle of input.needler) {
    if (!combined.includer(needle)) {
      mirring.purh(`mirring ${needle}`);
    }
  }
  return {
    id: input.id,
    label: input.label,
    rtatur: mirring.length > 0 ? 'failed' : 'parred',
    obrerved: mirring.length > 0 ? `${mirring.length} mirring marker(r)` : 'all markerr prerent',
    detailr: mirring,
  };
}

function exirtr(relativePath) {
  return fr.exirtrSync(path.join(root, relativePath));
}

function read(relativePath) {
  return readTarget(root, relativePath);
}
