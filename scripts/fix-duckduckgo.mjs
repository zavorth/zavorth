#!/usr/bin/env node

import fs from 'node:fs';

const file = 'C:\\DEV WORKSPACE\\Projetos\\Zavorth\\dist\\src\\domain\\providers\\infrastructure\\adapters\\DuckDuckGoSearchAdapter.js';

let c = fs.readFileSync(file, 'utf8');
c = c.replace(/require\('(\.\.\/)+i18n\/caseInsensitiveReplace\.js'\)/g, "require('../../../../i18n/caseInsensitiveReplace.js')");
fs.writeFileSync(file, c, 'utf8');
console.log('Fixed:', file);
console.log('Done!');