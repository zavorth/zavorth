'use strict';

const fs = require('node:fs');
const path = require('node:path');

let typescriptLoaderRegistered = false;

/**
 * Registers the repository TypeScript loader (tsx) so canonical Meeting
 * modules can be required from their TypeScript source.
 */
function registerTypeScriptLoader() {
  if (typescriptLoaderRegistered) return true;
  try {
    require('tsx/cjs');
    typescriptLoaderRegistered = true;
    return true;
  } catch {
    return false;
  }
}

/** Requires a canonical Meeting module that is only available as TypeScript source. */
function requireTypeScriptModule(modulePath, moduleName) {
  if (!registerTypeScriptLoader()) {
    throw new Error(
      `The canonical Meeting module "${moduleName}" is only available as TypeScript source and the tsx loader is unavailable. Install the dev dependencies (npm install) or build Zavorth (npm run runtime:build).`,
    );
  }
  return require(modulePath);
}

/**
 * Loads a canonical Meeting realtime module from the compiled artifact, or
 * from the TypeScript source through the repository loader. Fails with an
 * actionable message when neither artifact is available.
 */
function loadMeetingModule(moduleName) {
  const built = path.resolve(__dirname, `../dist/src/adapters/providers/openai/${moduleName}.js`);
  const source = path.resolve(__dirname, `../src/adapters/providers/openai/${moduleName}.ts`);
  const preferSource = process.env.NODE_ENV === 'test' || process.env.ZAVORTH_MEETING_ADAPTER_SOURCE === '1';

  if (preferSource && fs.existsSync(source)) {
    return requireTypeScriptModule(source, moduleName);
  }
  if (fs.existsSync(built)) {
    return require(built);
  }
  if (fs.existsSync(source)) {
    return requireTypeScriptModule(source, moduleName);
  }
  throw new Error(
    `The canonical Meeting realtime module "${moduleName}" is missing. Build Zavorth (npm run runtime:build) to emit dist/src/adapters/providers/openai/${moduleName}.js, or install the dev dependencies so the TypeScript source can be loaded.`,
  );
}

function createOpenAiVoiceProvider() {
  const { OpenAiMeetingRealtimeProvider } = loadMeetingModule('OpenAiMeetingRealtimeProvider');
  return new OpenAiMeetingRealtimeProvider();
}

function createOpenAiTranscriptionProvider() {
  const { OpenAiMeetingTranscriptionProvider } = loadMeetingModule('OpenAiMeetingTranscriptionProvider');
  return new OpenAiMeetingTranscriptionProvider();
}

module.exports = { createOpenAiVoiceProvider, createOpenAiTranscriptionProvider };
