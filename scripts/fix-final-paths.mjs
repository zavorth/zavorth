#!/usr/bin/env node

import fs from 'node:fs';

const fixes = [
  {
    file: 'C:\\DEV WORKSPACE\\Projetos\\Zavorth\\dist\\src\\domain\\execution\\infrastructure\\adapters\\WebResearchLiveAdapters.js',
    patterns: [
      { from: /require\('(\.\.\/)+i18n\/caseInsensitiveReplace\.js'\)/g, to: "require('../../../../i18n/caseInsensitiveReplace.js')" },
    ],
  },
  {
    file: 'C:\\DEV WORKSPACE\\Projetos\\Zavorth\\dist\\src\\domain\\providers\\infrastructure\\adapters\\SearchQueryAugmentor.js',
    patterns: [
      { from: /require\('(\.\.\/)+i18n\/caseInsensitiveReplace\.js'\)/g, to: "require('../../../../i18n/caseInsensitiveReplace.js')" },
    ],
  },
  {
    file: 'C:\\DEV WORKSPACE\\Projetos\\Zavorth\\dist\\src\\domain\\providers\\infrastructure\\adapters\\NewsRssAdapter.js',
    patterns: [
      { from: /require\('(\.\.\/)+logger\.js'\)/g, to: "require('../../../../logger.js')" },
      { from: /require\('(\.\.\/)+i18n\/caseInsensitiveReplace\.js'\)/g, to: "require('../../../../i18n/caseInsensitiveReplace.js')" },
    ],
  },
];

for (const fix of fixes) {
  let c = fs.readFileSync(fix.file, 'utf8');
  for (const p of fix.patterns) {
    c = c.replace(p.from, p.to);
  }
  fs.writeFileSync(fix.file, c, 'utf8');
  console.log('Fixed:', fix.file);
}

console.log('Done!');