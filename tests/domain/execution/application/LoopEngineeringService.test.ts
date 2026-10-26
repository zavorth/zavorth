import { LoopEngineeringService } from '../../../../src/domain/execution/application/LoopEngineeringService.js';
import { LlmRuntimeService } from '../../../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';

describe('LoopEngineeringService', () => {
  let llmSpy: jest.SpyInstance;
  let service: LoopEngineeringService;
  const sessionId = 'test-session-id';

  beforeEach(() => {
    service = new LoopEngineeringService();
    llmSpy = jest.spyOn(LlmRuntimeService.prototype, 'chat');
  });

  afterEach(async () => {
    llmSpy.mockRestore();
    await service.clearSessionState(sessionId);
  });

  it('correctly transitions state machine for automatic loop', async () => {
    llmSpy.mockImplementation(async (messages: Array<Record<string, unknown>>) => {
      const prompt = String(messages[messages.length - 1].content || '');
      if (prompt.includes('You are an expert QA engineer')) {
        return {
          content: JSON.stringify({
            criteria: ['C1: syntax', 'C2: logic', 'C3: output'],
          }),
          toolCalls: [],
          finishReason: 'stop',
        };
      }
      if (prompt.includes('You are an expert software developer')) {
        return {
          content: '```javascript\nconsole.log("hello test");\n```',
          toolCalls: [],
          finishReason: 'stop',
        };
      }
      if (prompt.includes('You are an expert code judge')) {
        return {
          content: JSON.stringify({
            grades: { criterion1: 9, criterion2: 9, criterion3: 9 },
            average: 9.0,
            weakPoint: 'criterion2',
            critique: 'None',
          }),
          toolCalls: [],
          finishReason: 'stop',
        };
      }
      if (prompt.includes('You are a software engineer')) {
        return {
          content: 'Diff plan description',
          toolCalls: [],
          finishReason: 'stop',
        };
      }
      return { content: '', toolCalls: [], finishReason: 'stop' };
    });

    const initResult = await service.initiateLoop(sessionId, 'Test Task', { auto: true });
    expect(initResult).toContain('Engineering loop finished');
    expect(initResult).toContain('criterion1');
    expect(initResult).toContain('Diff plan description');

    const state = await service.getSessionState(sessionId);
    expect(state.status).toBe('IDLE');
  });

  it('correctly transitions state machine for guided loop', async () => {
    llmSpy.mockImplementation(async (messages: Array<Record<string, unknown>>) => {
      const prompt = String(messages[messages.length - 1].content || '');
      if (prompt.includes('You are an expert requirements engineer')) {
        return {
          content: JSON.stringify(['Question A', 'Question B']),
          toolCalls: [],
          finishReason: 'stop',
        };
      }
      if (prompt.includes('You are an expert QA engineer')) {
        return {
          content: JSON.stringify({
            criteria: ['C1: syntax', 'C2: logic', 'C3: output'],
          }),
          toolCalls: [],
          finishReason: 'stop',
        };
      }
      if (prompt.includes('You are an expert software developer')) {
        return {
          content: '```javascript\nconsole.log("hello guided");\n```',
          toolCalls: [],
          finishReason: 'stop',
        };
      }
      if (prompt.includes('You are an expert code judge')) {
        return {
          content: JSON.stringify({
            grades: { criterion1: 8, criterion2: 8, criterion3: 8 },
            average: 8.0,
            weakPoint: 'criterion1',
            critique: 'Fine',
          }),
          toolCalls: [],
          finishReason: 'stop',
        };
      }
      if (prompt.includes('You are a software engineer')) {
        return {
          content: 'Guided diff plan',
          toolCalls: [],
          finishReason: 'stop',
        };
      }
      return { content: '', toolCalls: [], finishReason: 'stop' };
    });

    const initResult = await service.initiateLoop(sessionId, 'Guided Task');
    expect(initResult).toContain('Select the execution mode');

    let state = await service.getSessionState(sessionId);
    expect(state.status).toBe('WAITING_FOR_LOOP_MODE');

    // Select mode 2 (grill)
    const grillStart = await service.processInput(sessionId, 'user-1', '2');
    expect(grillStart).toContain('Starting clarification questions');
    expect(grillStart).toContain('Question A');

    state = await service.getSessionState(sessionId);
    expect(state.status).toBe('GRILLING');
    expect(state.grillState?.currentQuestionIndex).toBe(0);

    // Answer Question A
    const nextQuestion = await service.processInput(sessionId, 'user-1', 'Answer A');
    expect(nextQuestion).toContain('Question 2');
    expect(nextQuestion).toContain('Question B');

    state = await service.getSessionState(sessionId);
    expect(state.status).toBe('GRILLING');
    expect(state.grillState?.currentQuestionIndex).toBe(1);

    // Answer Question B -> triggers execution loop
    const finalResult = await service.processInput(sessionId, 'user-1', 'Answer B');
    expect(finalResult).toContain('Engineering loop finished');
    expect(finalResult).toContain('Guided diff plan');

    state = await service.getSessionState(sessionId);
    expect(state.status).toBe('IDLE');
  });

  it('respects the maximum 5 iterations stopping condition', async () => {
    let judgeCallCount = 0;
    llmSpy.mockImplementation(async (messages: Array<Record<string, unknown>>) => {
      const prompt = String(messages[messages.length - 1].content || '');
      if (prompt.includes('You are an expert QA engineer')) {
        return {
          content: JSON.stringify({
            criteria: ['C1: syntax', 'C2: logic', 'C3: output'],
          }),
          toolCalls: [],
          finishReason: 'stop',
        };
      }
      if (prompt.includes('You are an expert software developer')) {
        return {
          content: 'console.log("iteration");',
          toolCalls: [],
          finishReason: 'stop',
        };
      }
      if (prompt.includes('You are an expert code judge')) {
        judgeCallCount++;
        return {
          content: JSON.stringify({
            grades: { criterion1: 5, criterion2: 5, criterion3: 5 },
            average: 5.0,
            weakPoint: 'criterion2',
            critique: 'Keep trying',
          }),
          toolCalls: [],
          finishReason: 'stop',
        };
      }
      if (prompt.includes('You are a software engineer')) {
        return {
          content: 'Diff plan',
          toolCalls: [],
          finishReason: 'stop',
        };
      }
      return { content: '', toolCalls: [], finishReason: 'stop' };
    });

    const result = await service.runAutoLoop(sessionId, 'user-1', 'Infinite Task');
    expect(judgeCallCount).toBe(5);
    expect(result).toContain('Engineering loop finished');
    expect(result).toContain('Iteration 5: Average 5.00');
  });
});
