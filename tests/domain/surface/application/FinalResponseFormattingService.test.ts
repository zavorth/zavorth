import { FinalResponseFormattingService } from '../../../../src/domain/surface/application/FinalResponseFormattingService.js';

describe('FinalResponseFormattingService', () => {
  it('formats file previews with a friendlier intro and section title', () => {
    const service = new FinalResponseFormattingService();
    const text = service.formatFilePreview('Found file index.html', 'index.html');

    expect(text).toContain('Delivery ready');
    expect(text).toContain('This file is ready for delivery.');
    expect(text).toContain('File: index.html');
    expect(text).toContain('Quick summary:');
    expect(text).toContain('Found file index.html');
  });
});
