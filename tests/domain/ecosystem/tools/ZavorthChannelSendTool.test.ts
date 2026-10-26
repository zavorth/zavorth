import { ZavorthChannelSendTool } from '../../../../src/domain/ecosystem/tools/ZavorthChannelSendTool';

describe('ZavorthChannelSendTool', () => {
  const tool = new ZavorthChannelSendTool();

  it('exposes correct name', () => {
    expect(tool.name).toBe('zavorth_channel_send');
  });

  it('returns error when required params missing', async () => {
    const result = await tool.execute({});
    expect(result).toContain('Error');
  });

  it('returns error when message is missing', async () => {
    const result = await tool.execute({ channel: 'telegram', recipient: '123' });
    expect(result).toContain('Error');
    expect(result).toContain('message');
  });

  it('returns error for invalid channel', async () => {
    const result = await tool.execute({
      channel: 'carrier_pigeon',
      recipient: '123',
      message: 'Hello',
    });
    expect(result).toContain('Error');
    expect(result).toContain('invalid');
  });

  it('sends to telegram', async () => {
    const result = await tool.execute({
      channel: 'telegram',
      recipient: '123456',
      message: 'Hello from Zavorth',
    });
    expect(result).toContain('Telegram');
    expect(result).toContain('sent');
  });

  it('sends to discord', async () => {
    const result = await tool.execute({
      channel: 'discord',
      recipient: '789',
      message: 'Hello Discord',
    });
    expect(result).toContain('Discord');
  });

  it('sends to email', async () => {
    const result = await tool.execute({
      channel: 'email',
      recipient: 'test@example.com',
      message: 'Hello Email',
    });
    expect(result).toContain('SMTP');
  });

  it('sends to whatsapp', async () => {
    const result = await tool.execute({
      channel: 'whatsapp',
      recipient: '+5511999999999',
      message: 'Hello WhatsApp',
    });
    expect(result).toContain('WhatsApp');
  });

  it('handles multi-channel send', async () => {
    const result = await tool.execute({
      channel: 'telegram',
      recipient: '123',
      message: 'Multi test',
      multi_channel: JSON.stringify([
        { channel: 'telegram', recipient: '111' },
        { channel: 'discord', recipient: '222' },
        { channel: 'slack', recipient: '333' },
      ]),
    });
    expect(result).toContain('Multi-channel');
    expect(result).toContain('3');
  });

  it('handles silent flag', async () => {
    const result = await tool.execute({
      channel: 'telegram',
      recipient: '123',
      message: 'Silent message',
      silent: true,
    });
    expect(result).toContain('sent');
  });

  it('handles reply_to', async () => {
    const result = await tool.execute({
      channel: 'telegram',
      recipient: '123',
      message: 'Reply test',
      reply_to: 'msg_456',
    });
    expect(result).toContain('sent');
  });
});
