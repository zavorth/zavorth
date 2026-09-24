import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { UsageActivitySettings } from './UsageActivitySettings';

describe('UsageActivitySettings', () => {
  it('renders the header and title correctly', async () => {
    await act(async () => {
      render(<UsageActivitySettings />);
    });
    expect(screen.getByText('Uso e Atividade')).toBeDefined();
    expect(
      screen.getByText('Histórico de consumo de tokens, conversas e ferramentas mais utilizadas')
    ).toBeDefined();
  });

  it('renders all 5 metric cards with proper labels', async () => {
    await act(async () => {
      render(<UsageActivitySettings />);
    });
    expect(screen.getByText('Total de tokens')).toBeDefined();
    expect(screen.getByText('Pico de tokens')).toBeDefined();
    expect(screen.getByText('Chat mais longo')).toBeDefined();
    expect(screen.getByText('Sequência atual')).toBeDefined();
    expect(screen.getByText('Maior sequência')).toBeDefined();
  });

  it('renders heatmap section, day labels and filter buttons', async () => {
    await act(async () => {
      render(<UsageActivitySettings />);
    });
    expect(screen.getByText('Atividade de tokens')).toBeDefined();
    expect(screen.getByText('Seg')).toBeDefined();
    expect(screen.getByText('Qua')).toBeDefined();
    expect(screen.getByText('Sex')).toBeDefined();

    const dailyBtn = screen.getByText('Diário');
    const weeklyBtn = screen.getByText('Semanal');
    const cumulativeBtn = screen.getByText('Acumulado');

    expect(dailyBtn).toBeDefined();
    expect(weeklyBtn).toBeDefined();
    expect(cumulativeBtn).toBeDefined();

    await act(async () => {
      fireEvent.click(weeklyBtn);
    });
    expect(weeklyBtn.className).toContain('text-white font-medium');

    await act(async () => {
      fireEvent.click(cumulativeBtn);
    });
    expect(cumulativeBtn.className).toContain('text-white font-medium');
  });

  it('renders insights of activity and most used tools columns', async () => {
    await act(async () => {
      render(<UsageActivitySettings />);
    });
    expect(screen.getByText('Insights de atividade')).toBeDefined();
    expect(screen.getByText('Ferramentas mais usadas')).toBeDefined();
    expect(screen.getByText('Modo rápido')).toBeDefined();
    expect(screen.getByText('Raciocínio mais usado')).toBeDefined();
    expect(screen.getByText('Habilidades exploradas')).toBeDefined();
    expect(screen.getByText('Total de habilidades usadas')).toBeDefined();
    expect(screen.getByText('Total de chats')).toBeDefined();
  });
});
