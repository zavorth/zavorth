const fs = require('fs');

const files = [
  'C:\\DEV WORKSPACE\\Projetos\\Zavorth\\dist\\src\\domain\\providers\\infrastructure\\adapters\\SearchQueryAugmentor.js',
  'C:\\DEV WORKSPACE\\Projetos\\Zavorth\\dist\\src\\domain\\providers\\infrastructure\\adapters\\DuckDuckGoSearchAdapter.js',
  'C:\\DEV WORKSPACE\\Projetos\\Zavorth\\dist\\src\\domain\\execution\\infrastructure\\adapters\\WebResearchLiveAdapters.js',
  'C:\\DEV WORKSPACE\\Projetos\\Zavorth\\dist\\src\\domain\\providers\\infrastructure\\adapters\\NewsRssAdapter.js'
];

for (const f of files) {
  let c = fs.readFileSync(f, 'utf8');
  // Fix the specific pattern: ../../i18n/caseInsensitiveReplace.js -> ../../../../i18n/caseInsensitiveReplace.js
  c = c.replace(/require\('\.\.\/\.\.\/i18n\/caseInsensitiveReplace\.js'\)/g, "require('../../../../i18n/caseInsensitiveReplace.js')");
  fs.writeFileSync(f, c, 'utf8');
  console.log('Fixed:', f);
}
console.log('Done!');