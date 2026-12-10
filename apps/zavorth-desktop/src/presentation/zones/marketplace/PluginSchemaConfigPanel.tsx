import React, { useEffect, useState } from 'react';
import { IconCheck, IconSettings2 } from '@tabler/icons-react';
import { fetchGatewayHttpJson } from '@/core/gateway/gatewayHttpClient';

export interface PluginConfigFieldItem {
  readonly key: string;
  readonly label: string;
  readonly type: 'string' | 'number' | 'boolean' | 'select';
  readonly description?: string;
  readonly defaultValue?: string | number | boolean;
  readonly options?: readonly string[];
  readonly secret?: boolean;
}

export interface PluginConfigSchemaItem {
  readonly pluginId: string;
  readonly pluginName: string;
  readonly version: string;
  readonly fields: readonly PluginConfigFieldItem[];
  readonly values: Readonly<Record<string, string | number | boolean>>;
}

export const PluginSchemaConfigPanel: React.FC = () => {
  const [schemas, setSchemas] = useState<readonly PluginConfigSchemaItem[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Record<string, string | number | boolean>>>({});
  const [savedPluginId, setSavedPluginId] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  useEffect(() => {
    void fetchGatewayHttpJson<{
      readonly ok?: boolean;
      readonly schemas?: readonly PluginConfigSchemaItem[];
    }>('/api/plugins/config-schemas')
      .then((res) => {
        const list = res.data?.schemas;
        if (res.ok && Array.isArray(list)) {
          setSchemas(list);
          const init: Record<string, Record<string, string | number | boolean>> = {};
          for (const item of list) {
            const vals: Record<string, string | number | boolean> = {};
            for (const f of item.fields) {
              vals[f.key] = item.values[f.key] ?? f.defaultValue ?? (f.type === 'boolean' ? false : '');
            }
            init[item.pluginId] = vals;
          }
          setDrafts(init);
        }
      })
      .catch(() => undefined);
  }, []);

  const updateField = (pluginId: string, key: string, value: string | number | boolean) => {
    setDrafts((prev) => ({
      ...prev,
      [pluginId]: { ...(prev[pluginId] ?? {}), [key]: value },
    }));
  };

  const handleSave = async (pluginId: string) => {
    setSavingId(pluginId);
    try {
      const res = await fetchGatewayHttpJson<{ readonly ok?: boolean }>('/api/plugins/config-values', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pluginId,
          values: drafts[pluginId] ?? {},
        }),
      });
      if (res.ok) {
        setSavedPluginId(pluginId);
        setTimeout(() => setSavedPluginId((cur) => (cur === pluginId ? null : cur)), 1500);
      }
    } finally {
      setSavingId(null);
    }
  };

  if (schemas.length === 0) {
    return (
      <div
        data-testid="plugin-schema-config-empty"
        className="mt-4 rounded-xl border border-zv-line-subtle bg-zv-sunken/50 p-3.5 text-[11.5px] text-zv-muted"
      >
        No plugins declare custom `configSchema` fields yet.
      </div>
    );
  }

  return (
    <div data-testid="plugin-schema-config-panel" className="mt-5 space-y-3 border-t border-zv-line-subtle pt-4">
      <div className="flex items-center gap-2">
        <IconSettings2 size={15} className="text-zv-secondary" />
        <h4 className="m-0 text-[13px] font-semibold text-zv-primary">
          Schema-Driven Plugin Settings
        </h4>
      </div>

      {schemas.map((schema) => {
        const pluginValues = drafts[schema.pluginId] ?? {};
        return (
          <div
            key={schema.pluginId}
            data-testid={`plugin-schema-card-${schema.pluginId}`}
            className="rounded-xl border border-zv-line bg-zv-raised/50 p-3.5 space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[12.5px] font-semibold text-zv-primary">{schema.pluginName}</span>
                <span className="ml-2 font-mono text-[10.5px] text-zv-muted">{`ver. ${schema.version}`}</span>
              </div>
              <button
                type="button"
                data-testid={`plugin-schema-save-${schema.pluginId}`}
                disabled={savingId === schema.pluginId}
                onClick={() => void handleSave(schema.pluginId)}
                className="inline-flex h-7 items-center gap-1 rounded-lg bg-zv-primary px-2.5 text-[11px] font-medium text-zv-canvas hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {savedPluginId === schema.pluginId ? <IconCheck size={12} /> : null}
                <span>{savedPluginId === schema.pluginId ? 'Saved' : 'Save'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {schema.fields.map((field) => {
                const val = pluginValues[field.key];
                if (field.type === 'boolean') {
                  return (
                    <label
                      key={field.key}
                      className="flex items-center justify-between gap-2 rounded-lg border border-zv-line-subtle bg-zv-sunken/60 px-2.5 py-2 text-[11.5px] text-zv-primary cursor-pointer"
                    >
                      <span>{field.label}</span>
                      <input
                        type="checkbox"
                        checked={Boolean(val)}
                        onChange={(e) => updateField(schema.pluginId, field.key, e.target.checked)}
                      />
                    </label>
                  );
                }
                if (field.type === 'select' && field.options) {
                  return (
                    <label key={field.key} className="flex flex-col gap-1 text-[11px] text-zv-secondary">
                      <span>{field.label}</span>
                      <select
                        value={String(val ?? '')}
                        onChange={(e) => updateField(schema.pluginId, field.key, e.target.value)}
                        className="h-8 rounded-lg border border-zv-line bg-zv-canvas px-2 text-[12px] text-zv-primary outline-none"
                      >
                        {field.options.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </label>
                  );
                }
                return (
                  <label key={field.key} className="flex flex-col gap-1 text-[11px] text-zv-secondary">
                    <span>{field.label}</span>
                    <input
                      type={field.secret ? 'password' : field.type === 'number' ? 'number' : 'text'}
                      value={String(val ?? '')}
                      onChange={(e) =>
                        updateField(
                          schema.pluginId,
                          field.key,
                          field.type === 'number' ? Number(e.target.value) : e.target.value,
                        )
                      }
                      className="h-8 rounded-lg border border-zv-line bg-zv-canvas px-2.5 text-[12px] text-zv-primary outline-none"
                    />
                  </label>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
};
