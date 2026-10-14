const fs = require('fs');
const path = require('path');
const target = path.resolve(__dirname, 'GovernedTerminalLifecycle.test.ts');
const content = fs.readFileSync(path.resolve(__dirname, 'GovernedTerminalLifecycle.template'), 'utf8');
fs.writeFileSync(target, content, 'utf8');
console.log('written:', fs.statSync(target).size, 'bytes');