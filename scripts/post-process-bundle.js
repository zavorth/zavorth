// Post-process script to rewrite dynamic requires in the bundle
const fs = require('fs');

const bundlePath = 'C:/DEV WORKSPACE/Projetos/Zavorth/dist-standalone/zavorth-bundle.cjs';
let bundleContent = fs.readFileSync(bundlePath, 'utf8');

const replacements = [
  // dynamicRequire calls - exact string matches
  ['dynamicRequire("../../../../shared/config/index.js")', 'require("@zavorth/shared-config/index")'],
  ['dynamicRequire("../../../../shared/config/sections/providerConfig.js")', 'require("@zavorth/shared-config/sections/providerConfig")'],
  ['dynamicRequire("../../../../shared/config/sections/providerConfig")', 'require("@zavorth/shared-config/sections/providerConfig")'],
  ['dynamicRequire("../../infrastructure/providers/ProviderControlPlaneOpsBridge.js")', 'require("@zavorth/execution-infrastructure-providers/ProviderControlPlaneOpsBridge")'],
  ['dynamicRequire("../../infrastructure/providers/ProviderControlPlaneOpsBridge")', 'require("@zavorth/execution-infrastructure-providers/ProviderControlPlaneOpsBridge")'],
  ['dynamicRequire("./ProviderConfigService.js")', 'require("@zavorth/shared-config/ProviderConfigService")'],
  
  // Static requires
  ['require("../../../../shared/config/index.js")', 'require("@zavorth/shared-config/index")'],
  ['require("../../../../shared/config/sections/providerConfig.js")', 'require("@zavorth/shared-config/sections/providerConfig")'],
  ['require("../../infrastructure/providers/ProviderControlPlaneOpsBridge.js")', 'require("@zavorth/execution-infrastructure-providers/ProviderControlPlaneOpsBridge")'],
  ['require("./ProviderConfigService.js")', 'require("@zavorth/shared-config/ProviderConfigService")'],
];

let bundle = fs.readFileSync('C:/DEV WORKSPACE/Projetos/Zavorth/dist-standalone/zavorth-bundle.cjs', 'utf8');

for (const [from, to] of [
  ['dynamicRequire("../../../../shared/config/index.js")', 'require("@zavorth/shared-config/index")'],
  ['dynamicRequire("../../../../shared/config/sections/providerConfig.js")', 'require("@zavorth/shared-config/sections/providerConfig")'],
  ['dynamicRequire("../../../../shared/config/sections/providerConfig")', 'require("@zavorth/shared-config/sections/providerConfig")'],
  ['dynamicRequire("../../infrastructure/providers/ProviderControlPlaneOpsBridge.js")', 'require("@zavorth/execution-infrastructure-providers/ProviderControlPlaneOpsBridge")'],
  ['dynamicRequire("../../infrastructure/providers/ProviderControlPlaneOpsBridge")', 'require("@zavorth/execution-infrastructure-providers/ProviderControlPlaneOpsBridge")'],
  ['dynamicRequire("./ProviderConfigService.js")', 'require("@zavorth/shared-config/ProviderConfigService")'],
  
  ['require("../../../../shared/config/index.js")', 'require("@zavorth/shared-config/index")'],
  ['require("../../../../shared/config/sections/providerConfig.js")', 'require("@zavorth/shared-config/sections/providerConfig")'],
  ['require("../../infrastructure/providers/ProviderControlPlaneOpsBridge.js")', 'require("@zavorth/execution-infrastructure-providers/ProviderControlPlaneOpsBridge")'],
  ['require("./ProviderConfigService.js")', 'require("@zavorth/shared-config/ProviderConfigService")'],
]) {
  bundle = bundle.split(from).join(to);
}

// Remove dynamicRequire helper
bundle = bundle.replace(/const dynamicRequire = typeof require !== "undefined" \? require : globalThis\.require;/g, '');
bundle = bundle.replace(/if \(typeof dynamicRequire !== "function"\) \{[\s\S]*?throw new ProviderRuntimeConfigUnavailableError\(\);\s*}/g, '');

fs.writeFileSync('C:/DEV WORKSPACE/Projetos/Zavorth/dist-standalone/zavorth-bundle.cjs', bundle);
console.log('Post-process done');