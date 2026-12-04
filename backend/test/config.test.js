const { parseOrigins } = require('../src/config');

describe('parseOrigins', () => {
  it('defaults to any origin', () => {
    expect(parseOrigins(undefined)).toBe('*');
    expect(parseOrigins('*')).toBe('*');
  });

  it('supports exact origins and wildcard preview URLs', () => {
    const [exact, pattern] = parseOrigins('https://app.vercel.app, https://app-*-team.vercel.app');
    expect(exact).toBe('https://app.vercel.app');
    expect(pattern.test('https://app-git-fix-123-team.vercel.app')).toBe(true);
    expect(pattern.test('https://evil.com/https://app-x-team.vercel.app')).toBe(false);
    expect(pattern.test('https://app-x.y-team.vercel.app')).toBe(false);
  });
});
