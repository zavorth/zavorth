const fs = require('fs');
const path = require('path');

const bundlePath = 'C:/DEV WORKSPACE/Projetos/Zavorth/dist-standalone/zavorth-bundle.cjs';

const replacements = [
  ['require("./privacy/PrivacyRedactor.js")', 'require("@zavorth/shared-config/privacy/PrivacyRedactor")'],
  ['require("./ToolGroupCatalog.js")', 'require("@zavorth/runtime-agent-tools/ToolGroupCatalog")'],
  ['require("../../../domain/commands/UniversalCommandRegistry.js")', 'require("@zavorth/domain-commands/UniversalCommandRegistry")'],
  ['require("../../../services/LocalEmbeddingService.js")', 'require("@zavorth/services/LocalEmbeddingService")'],
  ['require("./ToolGroupCatalog.js")', 'require("@zavorth/runtime-agent-tools/ToolGroupCatalog")'],
];

let bundleContent = require('fs').readFileSync('C:/DEV WORKSPACE/Projetos/Zavorth/dist-standalone/zavorth-bundle.cjs', 'utf8');

for (const [from, to] of [
  ['require("./privacy/PrivacyRedactor.js")', 'require("@zavorth/shared-config/privacy/PrivacyRedactor")'],
  ['require("./ToolGroupCatalog.js")', 'require("@zavorth/runtime-agent-tools/ToolGroupCatalog")'],
  ['require("../../../domain/commands/UniversalCommandRegistry.js")', 'require("@zavorth/domain-commands/UniversalCommandRegistry")'],
  ['require("../../../services/LocalEmbeddingService.js")', 'require("@zavorth/services/LocalEmbeddingService")'],
  ['require("./ToolGroupCatalog.js")', 'require("@zavorth/runtime-agent-tools/ToolGroupCatalog")'],
]) {
  bundleContent = bundleContent.split(from).join(to);
}

require('fs').writeFileSync('C:/DEV WORKSPACE/Projetos/Zavorth/dist-standalone/zavorth-bundle.cjs', bundleContent);
console.log('Post-process done');