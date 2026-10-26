import type {
  EngineeringIntent,
  EngineeringIntentRequest,
} from '../../contracts/core/EngineeringCoreContract.js';

export class EngineeringIntentService {
  public parse(request: EngineeringIntentRequest): EngineeringIntent | null {
    const rawText = String(request.rawText || '').trim();
    if (!rawText) {
      return null;
    }

    if (this.looksLikeNextStep(rawText)) {
      return {
        kind: 'next_step',
        objective: rawText,
        mutating: false,
        requiresSession: false,
        preferredProfile: 'safe',
        workspaceHint: request.workspaceHint || null,
        suggestedCommands: [],
      };
    }

    if (this.looksLikeUndo(rawText)) {
      return {
        kind: 'undo_change',
        objective: rawText,
        mutating: true,
        requiresSession: false,
        preferredProfile: 'trusted',
        workspaceHint: request.workspaceHint || null,
        suggestedCommands: [],
      };
    }

    const overlordIntent = this.parseSystemOverlordIntent(request, rawText);
    if (overlordIntent) {
      return overlordIntent;
    }

    if (this.looksLikeInstallAndRetry(rawText)) {
      return {
        kind: 'install_and_retry',
        objective: rawText,
        mutating: true,
        requiresSession: true,
        preferredProfile: 'trusted',
        workspaceHint: request.workspaceHint || null,
        suggestedCommands: ['npm install', 'npm test'],
      };
    }

    if (this.looksLikeDiagnoseBuild(rawText)) {
      return {
        kind: 'diagnose_build',
        objective: rawText,
        mutating: false,
        requiresSession: true,
        preferredProfile: 'safe',
        workspaceHint: request.workspaceHint || null,
        suggestedCommands: ['npm run build', 'npm test'],
      };
    }

    if (this.looksLikeProjectBootstrap(rawText)) {
      return {
        kind: 'create_project',
        objective: rawText,
        mutating: true,
        requiresSession: true,
        preferredProfile: 'trusted',
        workspaceHint: request.workspaceHint || null,
        suggestedCommands: ['npm init -y'],
      };
    }

    if (this.looksLikeGenericEngineering(rawText)) {
      const mutating = this.looksMutating(rawText);
      return {
        kind: 'generic_engineering',
        objective: rawText,
        mutating,
        requiresSession: mutating,
        preferredProfile: mutating ? 'trusted' : 'safe',
        workspaceHint: request.workspaceHint || null,
        suggestedCommands: [],
      };
    }

    return null;
  }

  private parseSystemOverlordIntent(
    request: EngineeringIntentRequest,
    rawText: string,
  ): EngineeringIntent | null {
    const tunnelIntent = this.parseTunnelIntent(request, rawText);
    if (tunnelIntent) {
      return tunnelIntent;
    }

    const wslIntent = this.parseWslIntent(request, rawText);
    if (wslIntent) {
      return wslIntent;
    }

    const dockerIntent = this.parseDockerIntent(request, rawText);
    if (dockerIntent) {
      return dockerIntent;
    }

    const browserIntent = this.parseBrowserIntent(request, rawText);
    if (browserIntent) {
      return browserIntent;
    }

    return null;
  }

  private parseBrowserIntent(
    request: EngineeringIntentRequest,
    rawText: string,
  ): EngineeringIntent | null {
    const normalized = rawText.toLowerCase();
    if (!normalized.includes('browser') && !normalized.includes('navegador')) {
      return null;
    }
    const url = this.extractUrl(rawText);
    if (!url) {
      return null;
    }
    return {
      kind: 'system_overlord_operation',
      objective: rawText,
      mutating: true,
      requiresSession: false,
      preferredProfile: 'dangerous',
      preferredCapability: 'browser.control',
      preferredAutonomyLevel: 5,
      workspaceHint: request.workspaceHint || null,
      suggestedCommands: [JSON.stringify({ action: 'navigate', url })],
    };
  }

  private parseTunnelIntent(
    request: EngineeringIntentRequest,
    rawText: string,
  ): EngineeringIntent | null {
    const normalized = rawText.toLowerCase();
    if (!normalized.includes('tunnel') && !normalized.includes('tunel') && !normalized.includes('túnel')) {
      return null;
    }
    const url = this.extractUrl(rawText);
    if (!url) {
      return null;
    }
    return {
      kind: 'system_overlord_operation',
      objective: rawText,
      mutating: true,
      requiresSession: false,
      preferredProfile: 'dangerous',
      preferredCapability: 'network.tunnel',
      preferredAutonomyLevel: 4,
      workspaceHint: request.workspaceHint || null,
      suggestedCommands: [JSON.stringify({ action: 'start', targetUrl: url })],
    };
  }

  private parseWslIntent(
    request: EngineeringIntentRequest,
    rawText: string,
  ): EngineeringIntent | null {
    const normalized = rawText.toLowerCase();
    if (!normalized.includes('wsl')) {
      return null;
    }
    const inlineCommand = this.extractInlineCommand(rawText);
    if (!inlineCommand) {
      return null;
    }
    const distribution = this.extractWslDistribution(rawText);
    return {
      kind: 'system_overlord_operation',
      objective: rawText,
      mutating: true,
      requiresSession: false,
      preferredProfile: 'trusted',
      preferredCapability: 'wsl.exec',
      preferredAutonomyLevel: 4,
      workspaceHint: request.workspaceHint || null,
      suggestedCommands: [
        JSON.stringify({
          command: 'bash',
          args: ['-lc', inlineCommand],
          ...(distribution ? { distribution } : {}),
        }),
      ],
    };
  }

  private parseDockerIntent(
    request: EngineeringIntentRequest,
    rawText: string,
  ): EngineeringIntent | null {
    const normalized = rawText.toLowerCase();
    if (!normalized.includes('docker')) {
      return null;
    }
    const inlineCommand = this.extractInlineCommand(rawText);
    if (!inlineCommand) {
      return null;
    }
    const container = this.extractDockerContainer(rawText);
    return {
      kind: 'system_overlord_operation',
      objective: rawText,
      mutating: true,
      requiresSession: false,
      preferredProfile: 'trusted',
      preferredCapability: 'docker.exec',
      preferredAutonomyLevel: 4,
      workspaceHint: request.workspaceHint || null,
      suggestedCommands: [
        JSON.stringify({
          command: inlineCommand,
          ...(container ? { container } : {}),
        }),
      ],
    };
  }

  private extractUrl(text: string): string | null {
    const match = String(text || '').match(/https?:\/\/[^\s'"]+/i);
    return match ? match[0] : null;
  }

  private extractInlineCommand(text: string): string | null {
    const backtickMatch = String(text || '').match(/`([^`]+)`/);
    if (backtickMatch?.[1]) {
      return backtickMatch[1].trim();
    }
    const colonMatch = String(text || '').match(/:\s*(.+)$/);
    if (colonMatch?.[1]) {
      return colonMatch[1].trim();
    }
    return null;
  }

  private extractWslDistribution(_text: string): string | null {
    return null;
  }

  private extractDockerContainer(_text: string): string | null {
    return null;
  }

  private looksLikeProjectBootstrap(text: string): boolean {
    const normalized = text.toLowerCase();
    const hasVerb = ['crie', 'criar', 'create', 'bootstrap', 'scaffold', 'inicie', 'init', 'monte'].some((token) =>
      normalized.includes(token),
    );
    const hasTarget = ['servidor', 'server', 'projeto', 'project', 'express', 'api', 'app', 'aplicacao', 'aplicação', 'service', 'servico'].some((token) =>
      normalized.includes(token),
    );
    return hasVerb && hasTarget;
  }

  private looksLikeDiagnoseBuild(text: string): boolean {
    const normalized = text.toLowerCase();
    const hasBuildTarget = ['build', 'compil', 'bundle', 'ci'].some((token) => normalized.includes(token));
    const hasFailureSignal = ['quebrou', 'broke', 'broken', 'falhou', 'failed', 'erro', 'error', 'por que', 'why', 'diagnos'].some((token) =>
      normalized.includes(token),
    );
    return hasBuildTarget && hasFailureSignal;
  }

  private looksLikeInstallAndRetry(text: string): boolean {
    const normalized = text.toLowerCase();
    const hasInstall = ['instal', 'dependencia', 'dependency', 'dependencies', 'npm i', 'pnpm i', 'yarn'].some((token) =>
      normalized.includes(token),
    );
    const hasRetry = ['retry', 'tentar', 'tente', 'novamente', 'de novo', 'rerun', 'rode'].some((token) =>
      normalized.includes(token),
    );
    return hasInstall && hasRetry;
  }

  private looksLikeNextStep(text: string): boolean {
    const normalized = text.toLowerCase();
    return ['proximo passo', 'próximo passo', 'next step', 'o que falta', 'what is next'].some((token) =>
      normalized.includes(token),
    );
  }

  private looksLikeUndo(text: string): boolean {
    const normalized = text.toLowerCase();
    return ['desfaca', 'desfaça', 'undo', 'rollback', 'reverta', 'revert'].some((token) =>
      normalized.includes(token),
    );
  }

  private looksLikeGenericEngineering(text: string): boolean {
    const normalized = text.toLowerCase();
    const engineeringSignals = [
      'typescript',
      'javascript',
      'python',
      'refactor',
      'refator',
      'patch',
      'bug',
      'lint',
      'typecheck',
      'src/',
      '.ts',
      '.js',
      '.tsx',
      '.jsx',
      '.py',
      '.json',
      'endpoint',
      'component',
      'modulo',
      'módulo',
      'module',
      'função',
      'funcao',
      'function',
    ];
    return engineeringSignals.some((signal) => normalized.includes(signal));
  }

  private looksMutating(text: string): boolean {
    const normalized = text.toLowerCase();
    return [
      'corrija',
      'corrigir',
      'fix',
      'crie',
      'criar',
      'create',
      'altere',
      'alterar',
      'update',
      'edite',
      'editar',
      'edit',
      'refatore',
      'refatorar',
      'refactor',
      'adicione',
      'adicionar',
      'add',
      'remova',
      'remover',
      'remove',
      'delete',
      'implemente',
      'implement',
    ].some((token) => normalized.includes(token));
  }
}
