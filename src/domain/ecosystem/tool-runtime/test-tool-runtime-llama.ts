import { LocalLlamaProvider } from '../../providers/infrastructure/adapters/LocalLlamaProvider.js';
import { ZavorthToolRuntimeOrchestrator } from './orchestrator/ZavorthToolRuntimeOrchestrator.js';
import type { ChatMessage, ToolDefinition } from '../../providers/domain/ports/ILanguageModelProvider.js';
import { asErrorLike } from '../../../utils/errorLike.js';
import { logger } from '../../../logger.js';

async function runTest() {
    logger.info('=== Starting manual test: llama.cpp + Zavorth Echo ===\n');

    const provider = new LocalLlamaProvider({
        baseUrl: 'http://localhost:11434/v1',
        modelName: 'gemma2:2b',
    });

    const orchestrator = new ZavorthToolRuntimeOrchestrator();

    const osTools = orchestrator.getSchemasForCategory('OS');
    logger.info(`[SYSTEM]: ${osTools.length} OS tool(s) registered.`);
    logger.info('[SCHEMAS]:', JSON.stringify(osTools, null, 2));

    const userPrompt = 'Open the browser at https://google.com';
    logger.info(`\n[USER]: ${userPrompt}`);
    logger.info(`[SYSTEM]: Extracting intent and sending it to the local LLM (${provider.name})...\n`);

    const messages: ChatMessage[] = [
        {
            role: 'system',
            content: 'You are Zavorth Echo, an intelligent assistant. Analyze the user request and call tools when useful.',
        },
        { role: 'user', content: userPrompt },
    ];

    try {
        const response = await provider.chat(messages, osTools as unknown as ToolDefinition[]);

        logger.info(`[LLM RESPONSE]: ${response.content || '(Empty ? focused on tool use)'}`);
        logger.info('[TOOL CALLS DETECTED]:', JSON.stringify(response.toolCalls, null, 2));

        if (response.toolCalls && response.toolCalls.length > 0) {
            for (const toolCall of response.toolCalls) {
                logger.info(`\n[ECHO]: Passing tool call '${toolCall.name}' to the security engine...`);

                const executionLog = await orchestrator.executePipeline(
                    userPrompt,
                    toolCall.name,
                    toolCall.arguments,
                );

                logger.info('[ECHO RESULT]:', executionLog);
            }
        } else {
            logger.info('\nThe LLM responded directly and did not invoke any tool.');
        }

        logger.info('\n[EXECUTION LOG]:', JSON.stringify(orchestrator.getExecutionLog(), null, 2));
    } catch (error: unknown) {
      const err = asErrorLike(error);
      logger.error('\n[X] Test failed:');
        if (err.message.includes('fetch failed') || err.message.includes('ECONNREFUSED')) {
            logger.error('  -> The local Llama/Ollama server is not running.');
            logger.error('  -> Make sure Ollama is open or the local llama.cpp server / LM Studio is on port 11434/8080.');
        } else {
            logger.error(err.message);
        }
    }
}

runTest();
