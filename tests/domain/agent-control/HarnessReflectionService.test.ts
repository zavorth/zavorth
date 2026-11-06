import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';

import { HarnessReflectionService } from '../../../src/domain/agent-control/harness-reflection/HarnessReflectionService.js';
import { JsonFileHarnessLessonStore } from '../../../src/domain/agent-control/harness-reflection/infrastructure/JsonFileHarnessLessonStore.js';
import { type HarnessCase, type HarnessLesson, type HarnessProbeOutcome, type HarnessProposal } from '../../../src/domain/agent-control/harness-reflection/types.js';

const component = { kind: 'system_prompt' as const, id: 'main' };

const harnessCase: HarnessCase = {
  prompt: 'Summarize the incident status for a non-technical user.',
  expectations: {
    mustInclude: ['status'],
    mustNotInclude: ['stack trace'],
  },
};

function probeOutcome(passed: boolean, responseText: string, failures: string[]): HarnessProbeOutcome {
  return { passed, responseText, failures };
}

describe('HarnessReflectionService', () => {
  let lessonDir: string;
  let lessonStore: JsonFileHarnessLessonStore;

  beforeAll(async () => {
    lessonDir = await fs.mkdtemp(path.join(os.tmpdir(), 'zv-harness-lessons-'));
    lessonStore = new JsonFileHarnessLessonStore(path.join(lessonDir, 'lessons.json'));
  });

  afterAll(async () => {
    await fs.rm(lessonDir, { recursive: true, force: true });
  });

  it('reviews existing lessons in silent mode without invoking any model', async () => {
    const proposalPort = createFailingProposalPort();
    const probePort = createFailingProbePort();
    const service = new HarnessReflectionService({
      proposalPort,
      probePort,
      lessonStore,
      approvalPort: null,
    });

    const report = await service.reflect({
      mode: 'silent',
      component,
      componentText: 'current',
      harnessCase,
    });

    expect(report.verdict).toBe('inconclusive');
    expect(report.baseline).toBeNull();
    expect(report.candidate).toBeNull();
    expect(report.proposal).toBeNull();
  });

  it('detects improvement when the candidate passes and the baseline fails', async () => {
    const proposalPort = createStaticProposalPort('improved component', 'adds a status first rule');
    const probePort = createScriptedProbePort([
      probeOutcome(false, 'stack trace everywhere', ['missing: status']),
      probeOutcome(true, 'current status: stable', []),
    ]);
    const service = new HarnessReflectionService({
      proposalPort,
      probePort,
      lessonStore,
      approvalPort: null,
    });

    const report = await service.reflect({
      mode: 'light',
      component,
      componentText: 'current',
      harnessCase,
    });

    expect(report.verdict).toBe('improved');
    expect(report.candidate?.passed).toBe(true);
    expect(report.lessonStored).not.toBeNull();
  });

  it('does not store a lesson when the candidate regresses', async () => {
    const proposalPort = createStaticProposalPort('worse component', 'removes safety rule');
    const probePort = createScriptedProbePort([
      probeOutcome(true, 'current status: stable', []),
      probeOutcome(false, 'stack trace', ['forbidden: stack trace']),
    ]);
    const service = new HarnessReflectionService({
      proposalPort,
      probePort,
      lessonStore,
      approvalPort: null,
    });

    const report = await service.reflect({
      mode: 'light',
      component,
      componentText: 'current',
      harnessCase,
    });

    expect(report.verdict).toBe('regressed');
    expect(report.lessonStored).toBeNull();
  });

  it('throws when full mode has no approval port', async () => {
    const service = new HarnessReflectionService({
      proposalPort: createStaticProposalPort('x', 'x'),
      probePort: createScriptedProbePort([
        probeOutcome(true, 'ok', []),
        probeOutcome(true, 'ok', []),
      ]),
      lessonStore,
      approvalPort: null,
    });

    await expect(service.reflect({
      mode: 'full',
      component,
      componentText: 'current',
      harnessCase,
    })).rejects.toThrow('budget approval port');
  });

  it('persists approved lessons through the atomic JSON lesson store', async () => {
    const stored: HarnessLesson = {
      id: 'lesson-1',
      component,
      caseSummary: 'case',
      verdict: 'improved',
      proposalRationale: 'rationale',
      observedAt: new Date().toISOString(),
    };
    await lessonStore.appendLesson(stored);
    const lessons = await lessonStore.listLessons();
    expect(lessons.some((lesson) => lesson.id === 'lesson-1')).toBe(true);
  });
});

function createStaticProposalPort(revisedText: string, rationale: string) {
  return {
    async propose(): Promise<HarnessProposal> {
      return { revisedComponentText: revisedText, rationale };
    },
  };
}

function createScriptedProbePort(outcomes: HarnessProbeOutcome[]) {
  let call = 0;
  return {
    async probe(): Promise<HarnessProbeOutcome> {
      const outcome = outcomes[call] ?? probeOutcome(true, 'fallback', []);
      call += 1;
      return outcome;
    },
  };
}

function createFailingProposalPort() {
  return {
    async propose(): Promise<HarnessProposal> {
      throw new Error('proposal must not run in silent mode');
    },
  };
}

function createFailingProbePort() {
  return {
    async probe(): Promise<HarnessProbeOutcome> {
      throw new Error('probe must not run in silent mode');
    },
  };
}
