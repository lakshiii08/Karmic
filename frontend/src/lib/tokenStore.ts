// Holds the current access/refresh tokens in memory (fast reads on every
// request) and mirrors them into sessionStorage (survives a page reload,
// cleared when the tab closes — matching the previous AuthContext's session
// lifetime). Kept as its own module, independent of AuthContext/apiClient,
// so apiClient can read/refresh tokens without a circular import back into
// the React context that uses apiClient for its own requests.

const ACCESS_KEY = 'karmic.auth.accessToken';
const REFRESH_KEY = 'karmic.auth.refreshToken';

let accessToken: string | null = sessionStorage.getItem(ACCESS_KEY);
let refreshToken: string | null = sessionStorage.getItem(REFRESH_KEY);

type SessionExpiredListener = () => void;
const sessionExpiredListeners = new Set<SessionExpiredListener>();

export function getAccessToken(): string | null {
  return accessToken;
}

export function getRefreshToken(): string | null {
  return refreshToken;
}

export function setTokens(tokens: { accessToken: string; refreshToken: string }): void {
  accessToken = tokens.accessToken;
  refreshToken = tokens.refreshToken;
  sessionStorage.setItem(ACCESS_KEY, tokens.accessToken);
  sessionStorage.setItem(REFRESH_KEY, tokens.refreshToken);
}

export function setAccessToken(token: string): void {
  accessToken = token;
  sessionStorage.setItem(ACCESS_KEY, token);
}

export function clearTokens(): void {
  accessToken = null;
  refreshToken = null;
  sessionStorage.removeItem(ACCESS_KEY);
  sessionStorage.removeItem(REFRESH_KEY);
}

/** Called by apiClient when a refresh attempt fails, so AuthContext can log the user out and redirect. */
export function onSessionExpired(listener: SessionExpiredListener): () => void {
  sessionExpiredListeners.add(listener);
  return () => sessionExpiredListeners.delete(listener);
}

export function notifySessionExpired(): void {
  clearTokens();
  sessionExpiredListeners.forEach((l) => l());
}
