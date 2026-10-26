import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import ts from 'typescript';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';

export interface DynamicCompileResult {
  readonly component: React.ComponentType<Record<string, unknown>>;
  readonly error?: Error;
}

export function compileDynamicComponent(
  componentCode: string,
): React.ComponentType<Record<string, unknown>> {
  const trimmed = String(componentCode || '').trim();
  if (!trimmed) {
    throw new Error('Cannot compile empty componentCode.');
  }

  // 1. Transpile TSX/TS/ES6 into CommonJS executable JS using TypeScript compiler
  const transpileOutput = ts.transpileModule(trimmed, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.React,
      esModuleInterop: true,
      allowJs: true,
    },
    reportDiagnostics: true,
  });

  if (transpileOutput.diagnostics && transpileOutput.diagnostics.length > 0) {
    const errorDiag = transpileOutput.diagnostics.find(
      (d) => d.category === ts.DiagnosticCategory.Error,
    );
    if (errorDiag) {
      const message = typeof errorDiag.messageText === 'string'
        ? errorDiag.messageText
        : errorDiag.messageText.messageText;
      throw new Error(`TypeScript compilation failed for componentCode: ${message}`);
    }
  }

  const jsCode = transpileOutput.outputText;

  // 2. Build safe require environment
  const safeExports: { default?: React.ComponentType<Record<string, unknown>>; [key: string]: unknown } = {};
  const safeModule = { exports: safeExports };

  const safeRequire = (specifier: string): unknown => {
    if (specifier === 'react') {
      return React;
    }
    if (specifier === 'react/jsx-runtime') {
      return { jsx: React.createElement, jsxs: React.createElement };
    }
    // Return empty mock for other safe imports
    return {};
  };

  // 3. Execute in isolated Function scope
  try {
    const factory = new Function(
      'React',
      'useState',
      'useEffect',
      'useMemo',
      'useCallback',
      'useRef',
      'exports',
      'module',
      'require',
      jsCode,
    );

    factory(
      React,
      useState,
      useEffect,
      useMemo,
      useCallback,
      useRef,
      safeExports,
      safeModule,
      safeRequire,
    );
  } catch (err: unknown) {
    logger.error('[DynamicComponentCompiler] Component evaluation threw an error', {
      error: err instanceof Error ? err.message : String(err),
    });
    throw err;
  }

  const resolved = safeModule.exports.default || safeModule.exports.Component || safeModule.exports;
  if (typeof resolved !== 'function') {
    throw new Error(
      `Compiled component does not export a valid React component function (found: ${typeof resolved}).`,
    );
  }

  return resolved as React.ComponentType<Record<string, unknown>>;
}

export const DynamicComponentCompiler = {
  compile(componentCode: string): { ok: boolean; component?: React.ComponentType<Record<string, unknown>>; error?: Error } {
    try {
      const component = compileDynamicComponent(componentCode);
      return { ok: true, component };
    } catch (err: unknown) {
      return { ok: false, error: err instanceof Error ? err : new Error(String(err)) };
    }
  },
};

