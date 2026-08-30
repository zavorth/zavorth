import { trimTrailingSlashes } from '../../src/bootstrap/bootstrapFoundation.js';

describe('trimTrailingSlashes', () => {
  it('removes a single trailing slash', () => {
    expect(trimTrailingSlashes('http://localhost:3000/')).toBe('http://localhost:3000');
  });

  it('removes multiple trailing slashes', () => {
    expect(trimTrailingSlashes('http://localhost:3000///')).toBe('http://localhost:3000');
  });

  it('keeps values without trailing slashes unchanged', () => {
    expect(trimTrailingSlashes('http://localhost:3000')).toBe('http://localhost:3000');
  });

  it('keeps inner slashes intact', () => {
    expect(trimTrailingSlashes('https://api.example.com/v1/health')).toBe('https://api.example.com/v1/health');
  });

  it('returns empty string for slash-only input', () => {
    expect(trimTrailingSlashes('///')).toBe('');
  });

  it('returns empty string for empty input', () => {
    expect(trimTrailingSlashes('')).toBe('');
  });
});
