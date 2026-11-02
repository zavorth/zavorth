const fs = require('fs');
const content = fs.readFileSync('scripts/smoke-entry-tui.mjs', 'utf8');

// Simple string replacement
const oldText = '    // 1) Default path → product home (offline; Code TUI is explicit via `zavorth code`)\n    const defaultRun = spawnCaptured(\'bin/zavorth.js\', [], {\n      ZAVORTH_CODE_BIN: localCmd,\n    });\n    assert(\n      defaultRun.status === 0,\n      `default zavorth failed: status=${defaultRun.status} stderr=${(defaultRun.stderr || \'\').trim()}`,\n    );\n    const defaultOut = String(defaultRun.stdout || \'\');\n    assert(\n      /Zavorth|product home|Usage:|capabilities/i.test(defaultOut),\n      `default path did not show product home: ${defaultOut}`,\n    );\n    assert(\n      !defaultOut.includes(\'TUI_OK\'),\n      `default path must not auto-launch Code TUI (got TUI local): ${defaultOut}`,\n    );\n    pass(\'node bin/zavorth.js defaults to product home (Code TUI is explicit)\');';

const newText = '    // 1) Default path → Code TUI (Phase 1: bare \'zavorth\' opens TUI)\n    const defaultRun = spawnCaptured(\'bin/zavorth.js\', [], {\n      ZAVORTH_CODE_BIN: localCmd,\n    });\n    assert(\n      defaultRun.status === 0,\n      `default zavorth failed: status=${defaultRun.status} stderr=${(defaultRun.stderr || \'').trim()}`,\n    );\n    const defaultOut = String(defaultRun.stdout || \'\');\n    assert(\n      defaultOut.includes(\'TUI_OK\'),\n      `default path must launch Code TUI (got TUI local): ${defaultOut}`,\n    );\n    pass(\'node bin/zavorth.js defaults to Code TUI (Phase 1 behavior)\');';

const newContent = content.replace(oldText, newText);
fs.writeFileSync('scripts/smoke-entry-tui.mjs', newContent, 'utf8');
console.log('Done');