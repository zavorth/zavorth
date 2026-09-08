import { readFileSync } from 'fs';
import { join , resolve} from 'path';


const zavorthControlDir = resolve(__dirname, '../../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control');

describe('ZavorthControlVisualPolish', () => {
  it('uses the real ZavorthControl shell with prototype-grade visual primitives', () => {
    const primitives = readFileSync(
      join(zavorthControlDir, 'components/ZavorthControlPrimitives.tsx'),
      'utf8',
    );
    const chatSurface = readFileSync(
      join(zavorthControlDir, 'components/ZavorthControlChatSurface.tsx'),
      'utf8',
    );
const chatComposer = readFileSync(
  join(zavorthControlDir, 'components/ZavorthControlChatComposer.tsx'),
  'utf8',
);

    expect(primitives).toContain('ZavorthControlFoxMark');
    expect(primitives).toContain('bcc-mascot__svg');
    expect(primitives).toContain('bcc-bridge__center');
    expect(primitives).toContain('bcc-dock__glyph');
    expect(chatSurface).toContain('bcc-suggestion-chips');
    expect(chatSurface).toContain('bcc-message__avatar');
expect(chatComposer).toContain('bcc-compose__input-frame');
    expect(chatSurface).toContain('bcc-active-run-state');
  });

  it('keeps the visual polish in CSS instead of hardcoding fake zavorthControl data', () => {
    const css = readFileSync(
      join(zavorthControlDir, 'styles/zavorthControl.css'),
      'utf8',
    );

    for (const requiredClass of [
      '.bcc-hero__eyebrow',
      '.bcc-suggestion-chip',
      '.bcc-message__avatar',
      '.bcc-compose__input-frame',
      '.bcc-active-run-state',
      '.bcc-dock__glyph',
      '.bcc-mascot__svg',
      '@keyframes bcc-float',
      '@keyframes bcc-gradient-flow',
    ]) {
      expect(css).toContain(requiredClass);
    }

    for (const forbiddenDemoValue of [
      '12,847',
      '3.2M',
      '$4.82',
      'RTX 4090',
      'A100',
      'gemini-3-flash',
      'claude-opus-4',
    ]) {
      expect(css).not.toContain(forbiddenDemoValue);
    }
  });

  it('documents the phase as polish over the runtime contract, not a replacement surface', () => {
    const docs = readFileSync(
      resolve(__dirname, '../../../docs/product-direction.md'),
      'utf8',
    );

    expect(docs).toContain('Improve zavorthControl, CLI, Telegram, and API flows around the same governed gateway.');
    expect(docs).toContain('No silent execution of sensitive actions.');
    expect(docs).toContain('stable command or UI surface');
  });
});
