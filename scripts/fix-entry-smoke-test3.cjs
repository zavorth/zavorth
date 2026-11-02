const fs = require('fs');
const content = fs.readFileSync('scripts/smoke-entry-tui.mjs', 'utf8');

// Replace the default path test to expect TUI instead of product home
const newContent = content.replace(
  `    // 1) Default path → product home (offline; Code TUI is explicit via \`zavorth code\`)
    const defaultRun = spawnCaptured('bin/zavorth.js', [], {
      ZAVORTH_CODE_BIN: localCmd,
    });
    assert(
      defaultRun.status === 0,
      \`default zavorth failed: status=\${defaultRun.status} stderr=\${(defaultRun.stderr || '').trim()}\`,
    );
    const defaultOut = String(defaultRun.stdout || '');
    assert(
      /Zavorth|product home|Usage:|capabilities/i.test(defaultOut),
      \`default path did not show product home: \${defaultOut}\`,
    );
    assert(
      !defaultOut.includes('TUI_OK'),
      \`default path must not auto-launch Code TUI (got TUI local): \${defaultOut}\`,
    );
    pass('node bin/zavorth.js defaults to product home (Code TUI is explicit)');`,
  `    // 1) Default path → Code TUI (Phase 1: bare 'zavorth' opens TUI)
    const defaultRun = spawnCaptured('bin/zavorth.js', [], {
      ZAVORTH_CODE_BIN: localCmd,
    });
    assert(
      defaultRun.status === 0,
      \`default zavorth failed: status=\${defaultRun.status} stderr=\${(defaultRun.stderr || '').trim()}\`,
    );
    const defaultOut = String(defaultRun.stdout || '');
    assert(
      defaultOut.includes('TUI_OK'),
      \`default path must launch Code TUI (got TUI local): \${defaultOut}\`,
    );
    pass('node bin/zavorth.js defaults to Code TUI (Phase 1 behavior)');`
);
fs.writeFileSync('scripts/smoke-entry-tui.mjs', newContent, 'utf8');
console.log('Done');