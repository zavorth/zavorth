import {
  renderCliSurfaceResponse,
  renderDiscordSurfaceResponse,
  renderPlainSurfaceResponse,
  renderTelegramSurfaceResponse,
} from '../../../../src/domain/surface/application/surface-response/SurfaceResponseRenderers.js';
import type { SurfaceResponse } from '../../../../src/contracts/surface/SurfaceResponseContract.js';

describe('SurfaceResponse citation integration', () => {
  const sampleResponse: SurfaceResponse = {
    version: 'surface-response/v1',
    intent: 'generic',
    tone: 'info',
    title: 'Research Findings',
    summary: 'Here is what we discovered ::citation{url="https://google.com/contacts" title="Google Contacts"} and ::citation{url="https://github.com" title="GitHub"} in our investigation.',
    blocks: [],
    actions: [],
  };

  it('renders Telegram responses with markdown links and inline keyboard URL buttons', () => {
    const rendered = renderTelegramSurfaceResponse(sampleResponse);
    expect(rendered.format).toBe('telegram-text');
    expect(rendered.text).toContain('[[1] Google Contacts](https://google.com/contacts)');
    expect(rendered.text).toContain('[[2] GitHub](https://github.com)');
    expect(rendered.native?.replyMarkup?.inline_keyboard).toBeDefined();

    const flatButtons = rendered.native!.replyMarkup!.inline_keyboard.flat();
    expect(flatButtons.some((b) => b.url === 'https://google.com/contacts')).toBe(true);
    expect(flatButtons.some((b) => b.url === 'https://github.com')).toBe(true);
  });

  it('renders Discord responses with markdown links and link button components', () => {
    const rendered = renderDiscordSurfaceResponse(sampleResponse);
    expect(rendered.format).toBe('discord-markdown');
    expect(rendered.text).toContain('[[1] Google Contacts](https://google.com/contacts)');
    expect(rendered.text).toContain('[[2] GitHub](https://github.com)');

    const flatButtons = rendered.native.components.flatMap((c) => c.components);
    expect(flatButtons.some((b) => b.url === 'https://google.com/contacts' && b.type === 2 && b.style === 5)).toBe(true);
    expect(flatButtons.some((b) => b.url === 'https://github.com' && b.type === 2 && b.style === 5)).toBe(true);
  });

  it('renders CLI responses with numbered brackets and sources appendix', () => {
    const rendered = renderCliSurfaceResponse(sampleResponse);
    expect(rendered.format).toBe('cli');
    expect(rendered.text).toContain('[1]');
    expect(rendered.text).toContain('[2]');
    expect(rendered.text).toContain('Sources:');
    expect(rendered.text).toContain('[1] Google Contacts: https://google.com/contacts');
    expect(rendered.text).toContain('[2] GitHub: https://github.com');
  });

  it('renders Plain text responses with numbered brackets and sources appendix', () => {
    const rendered = renderPlainSurfaceResponse(sampleResponse);
    expect(rendered.format).toBe('plain');
    expect(rendered.text).toContain('[1]');
    expect(rendered.text).toContain('[2]');
    expect(rendered.text).toContain('Sources:');
    expect(rendered.text).toContain('[1] Google Contacts: https://google.com/contacts');
  });
});
