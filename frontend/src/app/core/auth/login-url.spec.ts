import { returnTarget } from './login-url';

describe('returnTarget', () => {
  it.each(['/catalogue', '/plants/1?part=2', '/loginhistory'])('accepts %s', (url) => {
    expect(returnTarget(url)).toBe(url);
  });

  it.each([
    undefined,
    '',
    '/',
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    'javascript:alert(1)',
    '/login',
    '/login?returnUrl=%2Flogin',
  ])('replaces %s with the home page', (url) => {
    expect(returnTarget(url)).toBe('/plants');
  });
});
