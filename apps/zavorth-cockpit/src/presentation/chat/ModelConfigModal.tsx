import React, { useState } from 'react';
import { ModelCatalog, ModelOption } from '../../domain/provider/ModelCatalog';
import { IconX, IconCheck, IconSparkles } from '@tabler/icons-react';
import { IconKeyLock } from '../components/CockpitIcons';

export interface ModelConfigModalProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly selectedModel: ModelOption;
  readonly onSelectModel: (model: ModelOption) => void;
  readonly onSaveAccountKey: (apiKey: string) => Promise<void>;
}

export const ModelConfigModal: React.FC<ModelConfigModalProps> = ({
  isOpen,
  onClose,
  selectedModel,
  onSelectModel,
  onSaveAccountKey,
}) => {
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  if (!isOpen) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiKeyInput.trim()) return;
    setIsSaving(true);
    try {
      await onSaveAccountKey(apiKeyInput.trim());
      setApiKeyInput('');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm select-none animate-fade-in">
      <div className="w-full max-w-lg rounded-2xl border border-white/[0.1] bg-[#10141d] shadow-2xl p-6 text-slate-100 flex flex-col gap-5">
        {/* Modal Header */}
        <div className="flex items-center justify-between pb-3 border-b border-white/[0.06]">
          <div className="flex items-center gap-2">
            <IconSparkles size={18} className="text-emerald-400" />
            <h3 className="text-base font-semibold text-white tracking-tight">
              Configurar Modelos e Provedores
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <IconX size={18} />
          </button>
        </div>

        {/* Model Selection List */}
        <div className="space-y-2">
          <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">
            Selecione o Modelo Ativo
          </label>
          <div className="grid grid-cols-1 gap-2 max-h-56 overflow-y-auto custom-scrollbar pr-1">
            {ModelCatalog.AVAILABLE_MODELS.map((model) => {
              const isSelected = model.id === selectedModel.id;

              return (
                <button
                  key={model.id}
                  type="button"
                  onClick={() => onSelectModel(model)}
                  className={`w-full text-left p-3 rounded-xl border transition-all flex items-center justify-between cursor-pointer ${
                    isSelected
                      ? 'border-emerald-500/50 bg-emerald-500/10 text-white'
                      : 'border-white/[0.06] bg-white/[0.02] text-slate-300 hover:bg-white/[0.05]'
                  }`}
                >
                  <div className="flex flex-col">
                    <span className="text-[13px] font-medium leading-snug">{model.displayName}</span>
                    <span className="text-[11px] text-slate-400 capitalize">
                      Provedor: {model.provider} • {(model.contextLimitTokens / 1000).toFixed(0)}k contexto
                    </span>
                  </div>

                  {isSelected && (
                    <div className="w-5 h-5 rounded-full bg-emerald-500 text-black flex items-center justify-center shrink-0">
                      <IconCheck size={13} stroke={3} />
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* API Key / Account Configuration Form */}
        <form onSubmit={handleSave} className="space-y-3 pt-2 border-t border-white/[0.06]">
          <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">
            Chave de Acesso / API Key para {selectedModel.displayName}
          </label>
          <div className="relative">
            <IconKeyLock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="password"
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder="Insira a chave (ex: nvapi-..., sk-ant-..., AIza...)"
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-white/[0.08] bg-black/40 text-slate-100 placeholder-slate-500 text-xs outline-none focus:border-emerald-500/60 transition-colors"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSaving || !apiKeyInput.trim()}
              className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
                apiKeyInput.trim() && !isSaving
                  ? 'bg-emerald-500 hover:bg-emerald-400 text-black cursor-pointer shadow-md'
                  : 'bg-white/[0.06] text-slate-500 cursor-not-allowed'
              }`}
            >
              {isSaving ? 'Salvando...' : 'Salvar & Conectar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
