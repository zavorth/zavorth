// ACP test fixture: prints garbage before the JSON response (simulates banners).

process.stdout.write('╔══════════════════════╗\n');
process.stdout.write('║  AGENT TUI BANNER    ║\n');
process.stdout.write('╚══════════════════════╝\n');
process.stdout.write('not json at all\n');
process.stdout.write('[INFO] starting...\n');

let buffer = '';
process.stdin.on('data', (chunk) => {
  buffer += chunk.toString('utf8');
  let newlineIndex = buffer.indexOf('\n');
  while (newlineIndex >= 0) {
    const line = buffer.slice(0, newlineIndex).trim();
    buffer = buffer.slice(newlineIndex + 1);
    if (line) {
      try {
        const parsed = JSON.parse(line);
        if (parsed.method === 'initialize') {
          process.stdout.write(`${JSON.stringify({
            jsonrpc: '2.0',
            id: parsed.id,
            result: { protocolVersion: 1, agentCapabilities: {} },
          })}\n`);
        }
      } catch {
        // ignore
      }
    }
    newlineIndex = buffer.indexOf('\n');
  }
});

process.stdin.on('end', () => process.exit(0));
setInterval(() => {}, 1_000);
