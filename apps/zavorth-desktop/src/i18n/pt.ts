import { defineLocale } from './define-locale'

export const pt = defineLocale({
  sidebar: {
    nav: {
      'new-session': 'Nova conversa',
      workbench: 'Bancada IDE',
      skills: 'Habilidades',
      messaging: 'Mensagens',
      artifacts: 'Artefatos',
      capabilities: 'Capacidades',
      cron: 'Tarefas Agendadas',
      bots: 'Bots Soberanos',
      sessions: 'Ciclo de Sessões'
    }
  },

  workbench: {
    title: 'Bancada de Trabalho',
    subtitle: 'Ambiente de desenvolvimento integrado',
    openFolder: 'Abrir Pasta',
    selectFolder: 'Selecionar Pasta de Trabalho',
    noFolderSelected: 'Nenhuma pasta de trabalho selecionada',
    noFolderDescription: 'Selecione um diretório de projeto para explorar arquivos, escrever código e executar comandos no terminal integrado.',
    noFileOpen: 'Nenhum Arquivo Selecionado',
    noFileDescription: 'Selecione um arquivo no explorador à esquerda para visualizar e editar seu conteúdo.',
    files: 'Arquivos',
    editor: 'Editor',
    terminal: 'Terminal',
    inspector: 'Inspetor',
    save: 'Salvar',
    saving: 'Salvando…',
    saved: 'Salvo',
    unsavedChanges: 'Alterações não salvas',
    closeTab: 'Fechar Aba',
    newFile: 'Novo Arquivo',
    refresh: 'Atualizar',
    toggleTerminal: 'Alternar Terminal',
    toggleExplorer: 'Alternar Explorador de Arquivos',
    toggleInspector: 'Alternar Inspetor de Contexto',
    fileSize: 'Tamanho',
    lines: 'linhas',
    chatMode: 'Conversa',
    workbenchMode: 'Bancada IDE',
    agentsMode: 'Agentes',
    switchModeTip: 'Alternar entre Conversa e Bancada IDE',
    runCommand: 'Executar Comando',
    terminalHelp: 'Shell interativo conectado à pasta do projeto.',
    projectDetails: 'Informações do Projeto',
    activeFile: 'Arquivo Ativo',
    gitStatus: 'Status do Git',
    cleanWorkingTree: 'Árvore de trabalho limpa'
  },

  notifications: {
    seeWhatsNew: 'Ver o que há de novo',
    updateReadyTitle: 'Atualização pronta',
    updateReadyMessage: count => `${count} atualizações disponíveis.`,
    updateReadyMessageUnknown: 'Nova versão do Zavorth disponível.'
  },

  capabilities: {
    title: 'Hub Universal de Capacidades & Introspecção',
    subtitle: 'Auto-conhecimento vivo do agente, introspecção dinâmica de ferramentas e testes em sandbox',
    ready: 'Pronto',
    mcp: 'Protocolos MCP',
    skills: 'Habilidades Autônomas',
    governed: 'Ferramentas Governadas',
    synthesizeSkill: 'Sintetizar Habilidade',
    sandboxConsole: 'Console Sandbox',
    runTest: 'Executar Teste em Sandbox',
    emptyTitle: 'Nenhuma Capacidade Encontrada',
    emptyDescription: 'Nenhuma capacidade registrada corresponde à sua busca ou categoria selecionada.'
  },
  bots: {
    title: 'Bots Soberanos',
    subtitle: 'Forja universal de personas com sincronização entre superfícies',
    forgeBot: 'Forjar Bot',
    createIntent: 'Forjar por Intenção',
    emptyTitle: 'Nenhum Bot Soberano Encontrado',
    emptyDescription: 'Crie agentes autônomos personalizados em linguagem natural ou especifique capacidades de domínio.',
    inspectInRail: 'Inspecionar na Barra',
    addToSwarm: 'Adicionar ao Enxame',
    editPersona: 'Editar Persona',
    deletePersona: 'Excluir Persona'
  },

  sessions: {
    exportBundle: 'Exportar Pacote .zsession',
    importBundle: 'Importar Pacote .zsession',
    exporting: 'Empacotando sessão…',
    importing: 'Desempacotando sessão…',
    bundleExportSuccess: 'Pacote de sessão exportado com sucesso',
    bundleImportSuccess: 'Sessão restaurada com sucesso a partir do pacote',
    bundleError: 'Erro ao processar pacote de sessão',
    offlineQueueTitle: 'Fila de Mensagens Offline',
    offlineQueuePending: (count: number) => `${count} mensagem(ns) pendentes na fila`,
    offlineQueueSyncing: 'Sincronizando mensagens com o núcleo…',
    offlineQueueSynced: 'Todas as mensagens foram entregues com sucesso',
    retryFailedJobs: 'Reintentar Mensagens com Falha',
    clearQueue: 'Limpar Fila',
    sessionSnapshotTitle: 'Snapshots e Checkpoints'
  },

  updates: {
    checking: 'Verificando atualizações…',
    checkFailedTitle: 'Falha ao verificar atualizações',
    allSetTitle: 'Tudo atualizado',
    latestBody: 'Você está usando a versão mais recente do Zavorth.',
    tryAgain: 'Tentar novamente',
    openDownloadPage: 'Abrir página de download',
    connectionSettings: 'Configurações de Conexão'
  },
  governance: {
    "toolApproval": {
      "authorizationRequired": "Autorização Necessária",
      "allowOnce": "Permitir Uma Vez",
      "allowSession": "Permitir na Sessão",
      "alwaysAllow": "Permitir Sempre",
      "deny": "Negar",
      "commandPreview": "Pré-visualização do Comando",
      "stateModifyingWarning": "Esta ação realiza modificações de estado ou executa comandos externos.",
      "permanentNotice": "A regra de política permanente será gravada nas preferências do workspace."
    },
    "checkpoint": {
      "restoreCheckpoint": "Restaurar Ponto de Verificação",
      "restoreConfirm": "Reverter o turno da sessão para este instantâneo? Ações posteriores serão descartadas.",
      "checkpointSaved": "Ponto de Verificação do Turno Registrado",
      "rollbackSuccess": "Sessão revertida com sucesso para o instantâneo.",
      "turnLabel": "Turno",
      "viewDiff": "Ver Alterações"
    }
  }
,
  tokenomics: {
    title: 'Inspetor de Raciocínio & Tokenomics',
    reasoning: 'Rastreamento Interno de Raciocínio',
    thinkingActive: 'Raciocinando…',
    thinkingComplete: 'Raciocinado',
    phaseAnalyzing: 'Analisando contexto',
    phasePlanning: 'Planejando ações',
    phaseExecuting: 'Executando ferramentas',
    phaseReflecting: 'Refletindo sobre resultados',
    phaseSynthesizing: 'Sintetizando resposta',
    phaseIdle: 'Inativo',
    tokens: 'Total de Tokens',
    inputTokens: 'Tokens de Entrada',
    outputTokens: 'Tokens de Saída',
    cacheTokens: 'Tokens em Cache',
    estimatedCost: 'Custo Estimado',
    tokensPerSecond: 'Velocidade (TPS)',
    contextWindow: 'Alocação da Janela de Contexto',
    remainingCapacity: 'Capacidade Restante',
    savingsCompaction: 'Tokens Economizados',
    turnHistory: 'Histórico de Telemetria por Turno',
    inspectDetails: 'Inspecionar Tokenomics na Barra Lateral',
    collapseReasoning: 'Recolher rastreamento de raciocínio',
    expandReasoning: 'Expandir rastreamento de raciocínio',
    burnRate: 'Taxa de Consumo',
    riskLow: 'Ideal',
    riskModerate: 'Moderado',
    riskCritical: 'Crítico',
    unmetered: 'Não tarifado',
    setRates: 'Definir Tarifas do Modelo',
    inputRatePrompt: 'Entrada ($ / 1M)',
    outputRatePrompt: 'Saída ($ / 1M)',
    saveRates: 'Salvar',
    cancelRates: 'Cancelar',
    ratePerMillion: 'Tarifa por 1M de tokens'
  },
  radar: {
      "title": "Radar de Latência e Integridade dos Provedores",
      "description": "Ping em tempo real, estimativa de TTFT e integridade dos endpoints em provedores de IA.",
      "probing": "Testando...",
      "probeAll": "Testar Todos os Endpoints",
      "activeEndpoints": "Provedores Monitorados",
      "averageLatency": "Latência Média",
      "optimalHealth": "Endpoints Ideais (<250ms)",
      "noResults": "Nenhuma métrica de provedor correspondente ao filtro.",
      "probeSingle": "Retestar este provedor"
  },
  folders: {
      "title": "Pastas Declarativas de Modelos",
      "description": "Organize modelos de IA em categorias e fluxos inteligentes para roteamento rápido baseado em perfis.",
      "createFolder": "Nova Pasta",
      "delete": "Excluir",
      "assignedModels": "Modelos Atribuídos",
      "noModelsAssigned": "Nenhum modelo atribuído a esta pasta ainda.",
      "modelPlaceholder": "ex: gpt-4o, claude-3-5-sonnet, gemini-2.0-flash",
      "addModel": "Adicionar Modelo",
      "selectFolder": "Selecione uma pasta para inspecionar ou gerenciar os modelos atribuídos.",
      "folderName": "Nome da Pasta",
      "folderDescription": "Descrição (Opcional)",
      "accentColor": "Cor de Destaque",
      "cancel": "Cancelar",
      "saveFolder": "Criar"
  }
})
