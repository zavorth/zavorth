#!/usr/bin/env node

import fs from 'node:fs';

const files = [
  'C:\\DEV WORKSPACE\\Projetos\\Zavorth\\dist\\src\\domain\\execution\\infrastructure\\adapters\\WebResearchLiveAdapters.js',
  'C:\\DEV WORKSPACE\\Projetos\\Zavorth\\dist\\src\\domain\\providers\\infrastructure\\adapters\\NewsRssAdapter.js',
  'C:\\DEV WORKSPACE\\Projetos\\Zavorth\\dist\\src\\domain\\providers\\infrastructure\\adapters\\SearchQueryAugmentor.js',
];

for (const f of files) {
  let c = fs.readFileSync(f, 'utf8');
  // Fix the caseInsensitiveReplace path - 5 levels up from these files to src root, then i18n/
  c = c.replace(/require\('(\.\.\/)+i18n\/caseInsensitiveReplace\.js'\)/g, "require('../../../../../i18n/caseInsensitiveReplace.js')");
  fs.writeFileSync(f, c, 'utf8');
  console.log('Fixed:', f);
}
console.log('Done!');