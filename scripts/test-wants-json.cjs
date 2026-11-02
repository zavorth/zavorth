const caps = require('../bin/lib/zavorth-capabilities.cjs');
console.log('wantsJson(["--json"]):', caps.wantsJson(['--json']));
console.log('wantsJson(["apply", "--json"]):', caps.wantsJson(['apply', '--json']));
console.log('wantsJson(["--json", "apply"]):', caps.wantsJson(['--json', 'apply']));
console.log('wantsJson(["apply"]):', caps.wantsJson(['apply']));