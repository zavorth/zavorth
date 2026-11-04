const fs = require('fs');

const f = 'C:\\DEV WORKSPACE\\Projetos\\Zavorth\\dist\\src\\domain\\providers\\infrastructure\\adapters\\DuckDuckGoSearchAdapter.js';
let c = fs.readFileSync(f, 'utf8');
c = c.replace(/require\('(\.\.\/)+i18n\/caseInsensitiveReplace\.js'\)/g, "require('../../../../i18n/caseInsensitiveReplace.js')");
fs.writeFileSync(f, c, 'utf8');
console.log('Fixed:', f);
console.log('Done!');