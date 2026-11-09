import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CompanionApp } from './CompanionApp';

class MockResizeObserver {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

describe('CompanionApp', () => {
  beforeEach(() => {
    globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;
    window.zavorthDesktop = {
      companion: {
        summon: vi.fn(),
        dismiss: vi.fn(),
        toggle: vi.fn(),
        resize: vi.fn(),
        getState: vi.fn(),
        dispatchPrompt: vi.fn().mockResolvedValue({ ok: true }),
        captureScreen: vi.fn().mockResolvedValue({
          ok: true,
          data: {
            thumbnailDataUrl: 'data:image/png;base64,mockCapture',
            byteSize: 1024,
          },
        }),
        onEvent: vi.fn(() => () => {}),
      },
    } as unknown as typeof window.zavorthDesktop;
  });

  it('renders in composer phase by default with input and action buttons', () => {
    render(<CompanionApp initialPhase="composer" />);

    expect(screen.getByPlaceholderText('Faça uma pergunta ou comando...')).toBeDefined();
    expect(screen.getByTitle('Anexar ou capturar tela')).toBeDefined();
    expect(screen.getByTitle('Modo de voz')).toBeDefined();
    expect(screen.getByTitle('Enviar (Enter)')).toBeDefined();
  });

  it('renders compact listening pill when in listening phase', () => {
    render(<CompanionApp initialPhase="listening" />);

    expect(screen.getByText('Listening...')).toBeDefined();
    expect(screen.queryByPlaceholderText('Faça uma pergunta ou comando...')).toBeNull();
  });

  it('switches from listening phase to composer phase on click', () => {
    render(<CompanionApp initialPhase="listening" />);

    const listeningPill = screen.getByText('Listening...').closest('div');
    expect(listeningPill).not.toBeNull();
    fireEvent.click(listeningPill!);

    expect(screen.getByPlaceholderText('Faça uma pergunta ou comando...')).toBeDefined();
  });

  it('renders thinking state when in thinking phase', () => {
    render(<CompanionApp initialPhase="thinking" />);

    expect(screen.getByText('Pensando...')).toBeDefined();
    expect(screen.getByTitle('Cancelar')).toBeDefined();
  });

  it('cancels thinking and returns to composer when cancel button is clicked', () => {
    render(<CompanionApp initialPhase="thinking" />);

    const cancelBtn = screen.getByTitle('Cancelar');
    fireEvent.click(cancelBtn);

    expect(screen.getByPlaceholderText('Faça uma pergunta ou comando...')).toBeDefined();
  });

  it('submits prompt on Enter keydown in textarea', async () => {
    const onDispatchPrompt = vi.fn().mockResolvedValue(undefined);
    render(<CompanionApp initialPhase="composer" onDispatchPrompt={onDispatchPrompt} />);

    const textarea = screen.getByPlaceholderText('Faça uma pergunta ou comando...');
    fireEvent.change(textarea, { target: { value: 'Analyze current active screen' } });
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false });

    await waitFor(() => {
      expect(onDispatchPrompt).toHaveBeenCalledWith('Analyze current active screen', []);
    });
  });

  it('does not submit on Shift+Enter (allows newline)', () => {
    const onDispatchPrompt = vi.fn();
    render(<CompanionApp initialPhase="composer" onDispatchPrompt={onDispatchPrompt} />);

    const textarea = screen.getByPlaceholderText('Faça uma pergunta ou comando...');
    fireEvent.change(textarea, { target: { value: 'First line' } });
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: true });

    expect(onDispatchPrompt).not.toHaveBeenCalled();
  });

  it('toggles attach popover when plus button is clicked', () => {
    render(<CompanionApp initialPhase="composer" />);

    const attachBtn = screen.getByTitle('Anexar ou capturar tela');
    expect(screen.queryByText('Capturar tela')).toBeNull();

    fireEvent.click(attachBtn);
    expect(screen.getByText('Capturar tela')).toBeDefined();
    expect(screen.getByText('Anexar imagem')).toBeDefined();

    fireEvent.click(attachBtn);
    expect(screen.queryByText('Capturar tela')).toBeNull();
  });

  it('captures screen when clicking "Capturar tela" in popover', async () => {
    const onCaptureScreen = vi.fn().mockResolvedValue({
      id: 'att-screen-1',
      name: 'Captura de Tela',
      thumbnailDataUrl: 'data:image/png;base64,thumb',
      byteSize: 2048,
    });

    render(<CompanionApp initialPhase="composer" onCaptureScreen={onCaptureScreen} />);

    const attachBtn = screen.getByTitle('Anexar ou capturar tela');
    fireEvent.click(attachBtn);

    const captureBtn = screen.getByText('Capturar tela');
    fireEvent.click(captureBtn);

    await waitFor(() => {
      expect(onCaptureScreen).toHaveBeenCalled();
      expect(screen.getByText('Captura de Tela')).toBeDefined();
    });
  });

  it('dismisses when Escape key is pressed', () => {
    const onDismiss = vi.fn();
    render(<CompanionApp initialPhase="composer" onDismiss={onDismiss} />);

    fireEvent.keyDown(window, { key: 'Escape' });

    expect(onDismiss).toHaveBeenCalled();
  });
});
