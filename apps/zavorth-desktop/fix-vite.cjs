const fs = require('fs');
const path = 'C:/DEV WORKSPACE/Projetos/Zavorth/apps/zavorth-desktop/vite.config.ts';
let c = fs.readFileSync(path, 'utf8');
if (!c.includes('nodeBuiltinsShimPlugin')) {
  c = c.replace(
    "import { injectGlobalsShimPlugin } from './vite.plugins/inject-globals-shim'",
    "import { injectGlobalsShimPlugin } from './vite.plugins/inject-globals-shim'\nimport { nodeBuiltinsShimPlugin } from './vite.plugins/node-builtins-shim'"
  );
  c = c.replace(
    "injectGlobalsShimPlugin(),\n    writeShimsAssetPlugin(),",
    "injectGlobalsShimPlugin(),\n    nodeBuiltinsShimPlugin(),\n    writeShimsAssetPlugin(),"
  );
  fs.writeFileSync(path, c, 'utf8');
  console.log('ok');
} else {
  console.log('ja existe');
}
