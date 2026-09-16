import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SecretMaskField } from '../../../apps/zavorth-desktop/src/views/panels/SecretMaskField';
import { SettingsPanel } from '../../../apps/zavorth-desktop/src/views/panels/SettingsPanel';
import { t } from '../../../apps/zavorth-desktop/src/i18n';

describe('SettingsPanel Tiering & SecretMaskField (16.1.3)', () => {
  describe('SecretMaskField', () => {
    it('renders masked password input by default with copy and reveal buttons', () => {
      const markup = renderToStaticMarkup(
        React.createElement(SecretMaskField, {
          label: 'API Key',
          value: 'sk-ant-api03-secret123456789',
        })
      );

      expect(markup).toContain('API Key');
      expect(markup).toContain('type="password"');
      expect(markup).toContain('masked');
      expect(markup).toContain('👁️');
    });

    it('renders custom placeholder when value is empty', () => {
      const markup = renderToStaticMarkup(
        React.createElement(SecretMaskField, {
          label: 'Bearer Token',
          value: '',
          placeholder: 'Enter token...',
        })
      );

      expect(markup).toContain('Bearer Token');
      expect(markup).toContain('placeholder="Enter token..."');
    });
  });

  describe('SettingsPanel', () => {
    it('renders General tier by default with Language and Secret Protection', () => {
      const mockProps = {
        events: [],
        nexusStatus: 'active',
        runtimeCapabilities: {
          contractVersion: '2.0.0',
          providers: {
            connected: [],
            configurable: [],
            blocked: [],
            selectableModelIds: [],
          },
        } as any,
        status: {
          running: true,
          baseUrl: 'http://127.0.0.1:4000',
          message: 'Online',
        } as any,
      };

      const markup = renderToStaticMarkup(
        React.createElement(SettingsPanel, mockProps)
      );

      // Verify Tier Switcher is rendered:
      expect(markup).toContain(t('settings.tierGeneral'));
      expect(markup).toContain(t('settings.tierAdvanced'));

      // Verify General Tier components are active:
      expect(markup).toContain(t('settings.language'));
      expect(markup).toContain('Credentials &amp; Secret Protection');
      expect(markup).toContain('Runtime Auth Token');
    });
  });
});
