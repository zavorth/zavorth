// Post-process script to rewrite dynamic requires in the final bundle
// Run after esbuild to fix any remaining dynamic requires

const fs = require('fs');
const path = require('path');

const bundlePath = 'C:/DEV WORKSPACE/Projetos/Zavorth/dist-standalone/zavorth-bundle.cjs';

const replacements = [
  // dynamicRequire calls - exact string matches
  ['dynamicRequire("../../../../shared/config/index.js")', 'require("@zavorth/shared-config/index")'],
  ['dynamicRequire("../../../../shared/config/sections/providerConfig.js")', 'require("@zavorth/shared-config/sections/providerConfig")'],
  ['dynamicRequire("../../../../shared/config/sections/providerConfig")', 'require("@zavorth/shared-config/sections/providerConfig")'],
  ['dynamicRequire("../../infrastructure/providers/ProviderControlPlaneOpsBridge.js")', 'require("@zavorth/execution-infrastructure-providers/ProviderControlPlaneOpsBridge")'],
  ['dynamicRequire("../../infrastructure/providers/ProviderControlPlaneOpsBridge")', 'require("@zavorth/execution-infrastructure-providers/ProviderControlPlaneOpsBridge")'],
  ['dynamicRequire("./ProviderConfigService.js")', 'require("@zavorth/shared-config/ProviderConfigService")'],
  
  // Also handle dynamicRequire2 (renamed in bundle)
  ['dynamicRequire2("../../../../shared/config/index.js")', 'require("@zavorth/shared-config/index")'],
  ['dynamicRequire2("../../../../shared/config/sections/providerConfig.js")', 'require("@zavorth/shared-config/sections/providerConfig")'],
  ['dynamicRequire2("../../../../shared/config/sections/providerConfig")', 'require("@zavorth/shared-config/sections/providerConfig")'],
  ['dynamicRequire2("../../infrastructure/providers/ProviderControlPlaneOpsBridge.js")', 'require("@zavorth/execution-infrastructure-providers/ProviderControlPlaneOpsBridge")'],
  ['dynamicRequire2("../../infrastructure/providers/ProviderControlPlaneOpsBridge")', 'require("@zavorth/execution-infrastructure-providers/ProviderControlPlaneOpsBridge")'],
  ['dynamicRequire2("./ProviderConfigService.js")', 'require("@zavorth/shared-config/ProviderConfigService")'],
  
  // Static requires
  ['require("../../../../shared/config/index.js")', 'require("@zavorth/shared-config/index")'],
  ['require("../../../../shared/config/sections/providerConfig.js")', 'require("@zavorth/shared-config/sections/providerConfig")'],
  ['require("../../infrastructure/providers/ProviderControlPlaneOpsBridge.js")', 'require("@zavorth/execution-infrastructure-providers/ProviderControlPlaneOpsBridge")'],
  ['require("./ProviderConfigService.js")', 'require("@zavorth/shared-config/ProviderConfigService")'],
];

let bundleContent = require('fs').readFileSync('C:/DEV WORKSPACE/Projetos/Zavorth/dist-standalone/zavorth-bundle.cjs', 'utf8');

for (const [from, to] of [
  ['dynamicRequire("../../../../shared/config/index.js")', 'require("@zavorth/shared-config/index")'],
  ['dynamicRequire("../../../../shared/config/sections/providerConfig.js")', 'require("@zavorth/shared-config/sections/providerConfig")'],
  ['dynamicRequire("../../../../shared/config/sections/providerConfig")', 'require("@zavorth/shared-config/sections/providerConfig")'],
  ['dynamicRequire("../../infrastructure/providers/ProviderControlPlaneOpsBridge.js")', 'require("@zavorth/execution-infrastructure-providers/ProviderControlPlaneOpsBridge")'],
  ['dynamicRequire2("../../../../shared/config/index.js")', 'require("@zavorth/shared-config/index")'],
  ['dynamicRequire2("../../../../shared/config/sections/providerConfig.js")', 'require("@zavorth/shared-config/sections/providerConfig")'],
  ['dynamicRequire2("../../../../shared/config/sections/providerConfig")', 'require("@zavorth/shared-config/sections/providerConfig")'],
  ['dynamicRequire2("../../infrastructure/providers/ProviderControlPlaneOpsBridge.js")', 'require("@zavorth/execution-infrastructure-providers/ProviderControlPlaneOpsBridge")'],
  ['dynamicRequire2("../../infrastructure/providers/ProviderControlPlaneOpsBridge")', 'require("@zavorth/execution-infrastructure-providers/ProviderControlPlaneOpsBridge")'],
  ['dynamicRequire2("./ProviderConfigService.js")', 'require("@zavorth/shared-config/ProviderConfigService")'],
  
  ['require("../../../../shared/config/index.js")', 'require("@zavorth/shared-config/index")'],
  ['require("../../../../shared/config/sections/providerConfig.js")', 'require("@zavorth/shared-config/sections/providerConfig")'],
  ['require("../../infrastructure/providers/ProviderControlPlaneOpsBridge.js")', 'require("@zavorth/execution-infrastructure-providers/ProviderControlPlaneOpsBridge")'],
  ['require("./ProviderConfigService.js")', 'require("@zavorth/shared-config/ProviderConfigService")'],
]) {
  bundleContent = bundleContent.split(from).join(to);
}

// Remove dynamicRequire helpers
bundleContent = bundleContent.replace(/const dynamicRequire\d* = typeof require !== "undefined" \? require : globalThis\.require;/g, '');
bundleContent = bundleContent.replace(/if \(typeof dynamicRequire\d* !== "function"\) \{[\s\S]*?throw new ProviderRuntimeConfigUnavailableError\d*\(\);\s*}/g, '');

require('fs').writeFileSync('C:/DEV WORKSPACE/Projetos/Zavorth/dist-standalone/zavorth-bundle.cjs', bundleContent);
console.log('Post-process done');