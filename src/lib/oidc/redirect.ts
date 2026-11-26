const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
const FORBIDDEN_SCHEMES = new Set(['javascript:', 'data:', 'file:', 'vbscript:', 'blob:', 'about:', 'ftp:']);

export function isLoopbackUri(uri: URL): boolean {
  return uri.protocol === 'http:' && LOOPBACK_HOSTS.has(uri.hostname);
}

export function isWebUrl(uri: URL): boolean {
  return uri.protocol === 'https:' || uri.protocol === 'http:';
}

export function assertRegistrableRedirect(value: string, allowNative: boolean): void {
  let uri: URL;
  try {
    uri = new URL(value);
  } catch {
    throw new Error(`"${value}" is not a valid URL.`);
  }
  if (uri.hash) throw new Error(`"${value}" must not contain a fragment.`);
  if (uri.username || uri.password) throw new Error(`"${value}" must not contain credentials.`);
  if (uri.protocol === 'https:' || isLoopbackUri(uri)) return;
  if (uri.protocol === 'http:') {
    throw new Error('HTTP is only allowed for localhost, 127.0.0.1, or [::1].');
  }
  if (FORBIDDEN_SCHEMES.has(uri.protocol)) {
    throw new Error(`The "${uri.protocol}" scheme is not allowed.`);
  }
  if (!allowNative) {
    throw new Error('Custom-scheme redirects are only allowed for public clients.');
  }
  if (!/^[a-z][a-z0-9+.-]*:$/i.test(uri.protocol)) {
    throw new Error(`"${uri.protocol}" is not a valid custom scheme.`);
  }
  if (uri.search) throw new Error(`"${value}" must not contain a query string.`);
}

export function redirectMatches(registered: string, requested: string): boolean {
  if (registered === requested) return true;
  try {
    const a = new URL(registered);
    const b = new URL(requested);
    if (!isLoopbackUri(a) || !isLoopbackUri(b)) return false;
    if (a.hostname !== b.hostname || a.pathname !== b.pathname) return false;
    if (a.search !== b.search || a.hash !== b.hash) return false;
    if (a.username !== b.username || a.password !== b.password) return false;
    return true;
  } catch {
    return false;
  }
}
