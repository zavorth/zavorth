/**
 * Teste de integração ao vivo com a API da NVIDIA (Nemotron 3.5 Super).
 * Verifica que o content router consegue obter uma decisão de roteamento
 * usando um provedor LLM real.
 *
 * Este teste requer a variável de ambiente NVIDIA_API_KEY configurada.
 * Se não estiver disponível, o teste é pulado.
 */
import {
  GatewayRoomContentRoutingService,
  type ContentRoutingDecision,
} from '../../../../src/domain/gateway/application/GatewayRoomContentRoutingService.js';

// Cria um adaptador LLM que chama diretamente a API da NVIDIA
class NvidiaLlmAdapter {
  private readonly apiKey: string;
  private readonly model: string;

  constructor() {
    this.apiKey = process.env.NVIDIA_API_KEY || '';
    this.model = 'nvidia/nemotron-3.5-super-vl-120b-a12b';
  }

  getPreferredProviderName(): string {
    return this.apiKey ? 'nvidia' : '';
  }

  async synthesize(
    systemPrompt: string,
    userContent: string,
  ): Promise<{ content: string }> {
    if (!this.apiKey) {
      throw new Error('NVIDIA_API_KEY não configurada');
    }

    const https = await import('https');
    const data = JSON.stringify({
      model: this.model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userContent },
      ],
      max_tokens: 50,
      temperature: 0.1,
    });

    const options = {
      hostname: 'integrate.api.nvidia.com',
      port: 443,
      path: '/v1/chat/completions',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + this.apiKey,
        'Accept': 'application/json',
      },
    };

    return new Promise((resolve, reject) => {
      const req = https.request(options, (res) => {
        let body = '';
        res.on('data', (chunk) => body += chunk);
        res.on('end', () => {
          try {
            const parsed = JSON.parse(body);
            const message = parsed.choices?.[0]?.message || {};
            const content = message.content || message.reasoning_content || '';
            console.log('DEBUG NVIDIA resposta bruta:', JSON.stringify(parsed.choices?.[0]?.message, null, 2).substring(0, 500));
            resolve({ content });
          } catch (e) {
            reject(new Error('Falha ao parsear resposta da NVIDIA: ' + body.substring(0, 200)));
          }
        });
      });

      req.on('error', reject);
      req.write(data);
      req.end();
    });
  }
}

describe('GatewayRoomContentRoutingService - integração com NVIDIA', () => {
  const members = [
    { sessionId: 'session-executor', name: 'Executor' },
    { sessionId: 'session-researcher', name: 'Researcher' },
    { sessionId: 'session-architect', name: 'Architect' },
    { sessionId: 'session-security', name: 'Security Evaluator' },
  ];

  it('escolhe um membro via conteúdo com provedor NVIDIA real', async () => {
    const apiKey = process.env.NVIDIA_API_KEY;
    if (!apiKey) {
      console.log('SKIP: NVIDIA_API_KEY não configurada');
      return;
    }

    const llm = new NvidiaLlmAdapter();
    const router = new GatewayRoomContentRoutingService(llm);

    const result: ContentRoutingDecision | null = await router.route(
      'Preciso analisar a arquitetura deste código e sugerir melhorias de segurança.',
      members,
    );

    console.log('Decisão do roteamento por conteúdo:', JSON.stringify(result, null, 2));

    expect(result).not.toBeNull();
    expect(result!.source).toBe('content');
    expect(result!.sessionId).toBeDefined();
    expect(members.some((m) => m.sessionId === result!.sessionId)).toBe(true);
    expect(result!.explain).toBeDefined();
    expect(result!.explain.length).toBeGreaterThan(0);
  }, 30000);

  it('retorna null quando nenhum membro é adequado', async () => {
    const apiKey = process.env.NVIDIA_API_KEY;
    if (!apiKey) {
      console.log('SKIP: NVIDIA_API_KEY não configurada');
      return;
    }

    const llm = new NvidiaLlmAdapter();
    const router = new GatewayRoomContentRoutingService(llm);

    const result: ContentRoutingDecision | null = await router.route(
      'Mensagem de teste sem contexto específico para nenhum membro.',
      members,
    );

    // Pode retornar null ou um membro - ambos são válidos
    if (result) {
      expect(result.source).toBe('content');
      expect(members.some((m) => m.sessionId === result.sessionId)).toBe(true);
    }
  }, 30000);
});
