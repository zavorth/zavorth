import http from 'node:http';

async function main(): Promise<void> {
  process.env.ALLOW_PRIVATE_PROVIDER_TARGETS = 'true';

  const server = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ result: { text: 'pong from quirky' } }));
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as { port: number }).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const { ProviderInterviewService } = await import(
    '../src/domain/providers/infrastructure/interview/ProviderInterviewService.js'
  );
  const svc = new ProviderInterviewService();
  const result = await svc.startInterview({
    providerId: 'quirky-e2e',
    baseUrl,
    apiKey: null,
    defaultModel: 'quirk-model',
  });

  console.log('=== INTERVIEW START RESULT ===');
  console.log('isHappyPath:', result.isHappyPath);
  console.log('observation:', result.probeResult?.observation);
  console.log('hasQuestions:', Boolean(result.session?.lastQuestion));

  if (!result.isHappyPath && result.session?.lastQuestion) {
    const q = result.session.lastQuestion;
    console.log('');
    console.log('=== NATURAL LANGUAGE QUESTION ===');
    console.log('title:', q.title || '(none)');
    console.log('observation:', q.observation);
    for (const choice of q.choices) {
      console.log(`  [${choice.actionType}] ${choice.label}`);
    }
    const authoringChoice = q.choices.find((choice) => choice.actionType === 'delegate_authoring');
    console.log('');
    console.log('agent-authoring option:', authoringChoice ? 'PRESENT (unexpected)' : 'RETIRED (expected)');
  }

  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  process.exitCode = 0;
}

main().catch((e) => {
  console.error('ERROR:', e);
  process.exit(1);
});
