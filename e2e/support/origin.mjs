/**
 * Address of the deployment that receives the password. Errors do not repeat the address, because
 * it could contain a password.
 */
export function readOrigin(environment) {
  const value = environment.E2E_BASE_URL ?? 'http://127.0.0.1:8080';
  if (!URL.canParse(value)) throw new Error('E2E_BASE_URL is not a valid address');
  const url = new URL(value);
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash)
    throw new Error('E2E_BASE_URL must not contain credentials or a path');
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local))
    throw new Error('E2E_BASE_URL must use HTTPS outside this computer');
  return url.origin;
}
