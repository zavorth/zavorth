/**
 * Control-shell surface strings owned by the canonical catalog. Generated
 * by scripts/migrate-surface-strings-to-catalog.mjs
 * from apps/zavorth-control-vite-shell/src/shell/locales/{en,pt}.ts (removed
 * after migration). Flat dotted-key dictionaries; the control shell layers
 * them over builtin catalogs at runtime (see the shell locales index).
 */

/** English control-shell strings (authorial source). */
export const controlShellEn = {
  "config.structuredView": "Structured view",
  "diagram.copy": "Copy source",
  "diagram.loading": "Rendering diagram…",
  "form.hideAdvanced": "Hide advanced",
  "form.noResults": "No settings match this filter.",
  "form.required": "Required",
  "form.searchPlaceholder": "Filter settings…",
  "form.showAdvanced": "Show advanced",
  "form.unsupported": "Unsupported field",
  "inbox.approve": "Approve",
  "inbox.dismiss": "Dismiss",
  "inbox.empty": "Nothing waiting. Approvals, risks and errors will show here.",
  "inbox.kind.approval": "Approval",
  "inbox.kind.risk": "Risk",
  "inbox.kind.runtime-error": "Runtime error",
  "inbox.kind.update": "Update",
  "inbox.open": "Open",
  "inbox.refresh": "Refresh",
  "inbox.section.blocking": "Blocking",
  "inbox.section.other": "Other",
  "inbox.title": "Needs your attention",
  "lightbox.close": "Close",
  "pet.status.busy": "Working with you",
  "pet.status.idle": "All calm",
  "pet.status.offline": "Resting",
  "terminal.connect": "Connect",
  "terminal.disconnected": "No session attached.",
  "terminal.title": "Terminal session",
  "terminal.writeGated": "Input needs approval in Approvals.",
} as const;

/** Portuguese control-shell strings. */
export const controlShellPt: Record<ShellDictionaryKey, string> = {
  "config.structuredView": "Visão estruturada",
  "diagram.copy": "Copiar fonte",
  "diagram.loading": "Renderizando diagrama…",
  "form.hideAdvanced": "Ocultar avançado",
  "form.noResults": "Nenhuma configuração corresponde ao filtro.",
  "form.required": "Obrigatório",
  "form.searchPlaceholder": "Filtrar configurações…",
  "form.showAdvanced": "Mostrar avançado",
  "form.unsupported": "Campo não suportado",
  "inbox.approve": "Aprovar",
  "inbox.dismiss": "Dispensar",
  "inbox.empty": "Nada pendente. Aprovações, riscos e erros aparecem aqui.",
  "inbox.kind.approval": "Aprovação",
  "inbox.kind.risk": "Risco",
  "inbox.kind.runtime-error": "Erro de execução",
  "inbox.kind.update": "Atualização",
  "inbox.open": "Abrir",
  "inbox.refresh": "Atualizar",
  "inbox.section.blocking": "Bloqueando",
  "inbox.section.other": "Outros",
  "inbox.title": "Precisa da sua atenção",
  "lightbox.close": "Fechar",
  "pet.status.busy": "Trabalhando com você",
  "pet.status.idle": "Tudo calmo",
  "pet.status.offline": "Descansando",
  "terminal.connect": "Conectar",
  "terminal.disconnected": "Nenhuma sessão conectada.",
  "terminal.title": "Sessão de terminal",
  "terminal.writeGated": "Entrada precisa de aprovação em Aprovações.",
};

export type ShellDictionaryKey = keyof typeof controlShellEn;
