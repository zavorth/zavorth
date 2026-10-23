import readline from 'readline';
import { FirecrackerSandboxRuntime } from '../src/domain/governance/infrastructure/sandbox/FirecrackerSandboxRuntime.ts';

const runtime = new FirecrackerSandboxRuntime();

function send(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

async function handleRequest(payload) {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Payload missing or invalid.');
  }

  if (payload.mode === 'status') {
    return { status: runtime.getStatus() };
  }

  if (payload.mode === 'execute') {
    return { result: await runtime.execute(payload.request) };
  }

  throw new Error(`Unknown mode: ${String(payload.mode || '')}`);
}

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

send({ event: 'ready' });

rl.on('line', async (line) => {
  const trimmed = String(line || '').trim();
  if (!trimmed) {
    return;
  }

  let envelope;
  try {
    envelope = JSON.parse(trimmed);
  } catch (error) {
    send({
      id: null,
      ok: false,
      error: `JSON invalid: ${error.message}`,
    });
    return;
  }

  const requestId = typeof envelope.id === 'string' ? envelope.id : null;

  try {
    const data = await handleRequest(envelope.payload);
    send({
      id: requestId,
      ok: true,
      data,
    });
  } catch (error) {
    send({
      id: requestId,
      ok: false,
      error: String(error?.message || error),
    });
  }
});

rl.on('close', () => {
  process.exit(0);
});
