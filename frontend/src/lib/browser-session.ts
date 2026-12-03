/**
 * Tells whether the browser is still the one the user signed in on, for sessions
 * without "remember me". A cookie without expiry: every tab of the browser sees it,
 * and the browser drops it when it closes. It is only a flag, it holds no credential.
 */
const NAME = 'icomply-auth-session';

function write(value: string, extra = '') {
  if (typeof document === 'undefined') return;
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${NAME}=${value}; path=/; SameSite=Lax${secure}${extra}`;
}

export const markBrowserSession = () => write('1');

export const clearBrowserSession = () => write('', '; max-age=0');

export const hasBrowserSession = () =>
  typeof document !== 'undefined' && document.cookie.split('; ').includes(`${NAME}=1`);
