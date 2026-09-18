import { useEffect, useMemo, useState } from 'react';
import { t } from '../i18n';
import {
  DEFAULT_IDENTITY_STUDIO_PROFILE,
  buildIdentityStudioPrompt,
  loadIdentityStudioProfile,
  resetIdentityStudioProfile,
  saveIdentityStudioProfile,
  type IdentityMemoryMode,
  type IdentitySessionPreset,
  type IdentityStudioProfile,
} from '../identity/identityStudio';

export function IdentityStudioPanel(props: { sessionId?: string | null }) {
  const [profile, setProfile] = useState<IdentityStudioProfile>(() =>
    loadIdentityStudioProfile(undefined, props.sessionId),
  );
  const [savedAt, setSavedAt] = useState<string>('');
  const promptPreview = useMemo(() => buildIdentityStudioPrompt(profile), [profile]);

  useEffect(() => {
    setProfile(loadIdentityStudioProfile(undefined, props.sessionId));
    setSavedAt('');
  }, [props.sessionId]);

  const update = <K extends keyof IdentityStudioProfile>(key: K, value: IdentityStudioProfile[K]) => {
    setProfile((current) => ({ ...current, [key]: value }));
  };

  const handleRulesChange = (value: string) => {
    update('rules', value.split('\n'));
  };

  const handleSave = () => {
    const saved = saveIdentityStudioProfile(profile, undefined, props.sessionId);
    setProfile(saved);
    setSavedAt(new Date().toLocaleTimeString());
    window.dispatchEvent(
      new CustomEvent('zvd:identity-studio:update', {
        detail: { sessionId: props.sessionId || 'global', profile: saved, prompt: buildIdentityStudioPrompt(saved) },
      }),
    );
  };

  const handleReset = () => {
    const next = resetIdentityStudioProfile(undefined, props.sessionId);
    setProfile(next);
    setSavedAt('');
  };

  return (
    <div className="zvd-identity-studio">
      <div className="zvd-settings-card">
        <div className="zvd-settings-card-title">{t('identity.title')}</div>
        <div className="zvd-settings-card-desc">{t('identity.description')}</div>
      </div>

      <div className="zvd-identity-grid">
        <div className="zvd-settings-card">
          <div className="zvd-settings-form-group">
            <label>{t('identity.agentName')}</label>
            <input
              className="zvd-settings-input"
              value={profile.agentName}
              onChange={(event) => update('agentName', event.target.value)}
              placeholder={DEFAULT_IDENTITY_STUDIO_PROFILE.agentName}
            />
          </div>

          <div className="zvd-settings-form-group">
            <label>{t('identity.voice')}</label>
            <textarea
              className="zvd-settings-textarea"
              value={profile.voice}
              onChange={(event) => update('voice', event.target.value)}
              rows={3}
            />
          </div>

          <div className="zvd-settings-form-group">
            <label>{t('identity.userProfile')}</label>
            <textarea
              className="zvd-settings-textarea"
              value={profile.userProfile}
              onChange={(event) => update('userProfile', event.target.value)}
              placeholder={t('identity.placeholder')}
              rows={4}
            />
          </div>
        </div>

        <div className="zvd-settings-card">
          <div className="zvd-settings-form-group">
            <label>{t('identity.rules')}</label>
            <textarea
              className="zvd-settings-textarea zvd-identity-rules"
              value={profile.rules.join('\n')}
              onChange={(event) => handleRulesChange(event.target.value)}
              rows={7}
            />
          </div>

          <div className="zvd-identity-row">
            <div className="zvd-settings-form-group">
              <label>{t('identity.memory')}</label>
              <select
                className="zvd-settings-select"
                value={profile.memoryMode}
                onChange={(event) => update('memoryMode', event.target.value as IdentityMemoryMode)}
              >
                <option value="off">{t('identity.memoryOff')}</option>
                <option value="session">{t('identity.memorySession')}</option>
                <option value="balanced">{t('identity.memoryBalanced')}</option>
                <option value="long-term">{t('identity.memoryLongTerm')}</option>
              </select>
            </div>

            <div className="zvd-settings-form-group">
              <label>{t('identity.sessionPreset')}</label>
              <select
                className="zvd-settings-select"
                value={profile.sessionPreset}
                onChange={(event) => update('sessionPreset', event.target.value as IdentitySessionPreset)}
              >
                <option value="default">{t('identity.presetDefault')}</option>
                <option value="developer">{t('identity.presetDeveloper')}</option>
                <option value="creator">{t('identity.presetCreator')}</option>
                <option value="business">{t('identity.presetBusiness')}</option>
                <option value="research">{t('identity.presetResearch')}</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      <div className="zvd-settings-card">
        <div className="zvd-settings-card-title">{t('identity.generatedContext')}</div>
        <pre className="zvd-identity-preview">{promptPreview}</pre>
      </div>

      <div className="zvd-identity-actions">
        <button type="button" className="zvd-onboarding-button zvd-onboarding-button--secondary" onClick={handleReset}>
          {t('identity.reset')}
        </button>
        <span className="zvd-identity-saved">
          {savedAt
            ? t('identity.savedAt').replace('{time}', savedAt)
            : t('identity.sessionScope').replace('{id}', props.sessionId || 'global')}
        </span>
        <button type="button" className="zvd-onboarding-button" onClick={handleSave}>
          {t('identity.save')}
        </button>
      </div>
    </div>
  );
}
