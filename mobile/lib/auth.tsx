import * as SecureStore from 'expo-secure-store';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { ApiError, apiRequest, type ApiOptions } from './api';

export type User = { id: string; email: string; displayName: string; locale: 'en' | 'my'; createdAt: string; updatedAt: string };
type Credentials = { email: string; password: string };
type Registration = Credentials & { displayName: string; locale?: User['locale'] };
type TokenPair = { accessToken: string; refreshToken: string; expiresIn: number };
type AuthState = {
  user: User | null;
  restoring: boolean;
  restoreError: string | null;
  restore: () => Promise<void>;
  signIn: (credentials: Credentials) => Promise<void>;
  signOut: () => Promise<void>;
  request: <T>(path: `/api/v1/${string}`, options?: ApiOptions) => Promise<T>;
};

const refreshKey = 'eainsu.refresh.v1';
let browserToken: string | null = null;

function readStoredToken(): Promise<string | null> {
  return Platform.OS === 'web' ? Promise.resolve(browserToken) : SecureStore.getItemAsync(refreshKey);
}

async function writeStoredToken(token: string | null): Promise<void> {
  if (Platform.OS === 'web') browserToken = token;
  else if (token) await SecureStore.setItemAsync(refreshKey, token);
  else await SecureStore.deleteItemAsync(refreshKey);
}

const AuthContext = createContext<AuthState | null>(null);

export function registerAccount(input: Registration) {
  return apiRequest<User>('/api/v1/auth/register', { method: 'POST', body: input });
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [restoring, setRestoring] = useState(true);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const epoch = useRef(0);
  const accessToken = useRef<string | null>(null);
  const refreshInFlight = useRef<Promise<string | null> | null>(null);
  const storageTail = useRef(Promise.resolve());

  const persist = useCallback((token: string | null, revision: number) => {
    const write = storageTail.current.then(async () => {
      if (epoch.current === revision) await writeStoredToken(token);
    });
    storageTail.current = write.catch(() => undefined);
    return write;
  }, []);

  const refresh = useCallback(() => {
    if (refreshInFlight.current) return refreshInFlight.current;

    const revision = epoch.current;
    const operation = (async () => {
      await storageTail.current;
      const token = await readStoredToken();
      if (!token || revision !== epoch.current) return null;
      let pair: TokenPair;
      try {
        pair = await apiRequest<TokenPair>('/api/v1/auth/refresh', { method: 'POST', body: { refreshToken: token } });
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 401) throw error;
        if (revision === epoch.current) {
          await persist(null, revision);
          if (revision === epoch.current) {
            epoch.current += 1;
            accessToken.current = null;
            setUser(null);
          }
        }
        return null;
      }

      await persist(pair.refreshToken, revision);
      if (revision !== epoch.current) return null;
      accessToken.current = pair.accessToken;
      return pair.accessToken;
    })();
    refreshInFlight.current = operation;
    const clear = () => {
      if (refreshInFlight.current === operation) refreshInFlight.current = null;
    };
    void operation.then(clear, clear);
    return operation;
  }, [persist]);

  const restore = useCallback(async () => {
    setRestoring(true);
    setRestoreError(null);
    const revision = epoch.current;
    try {
      const token = accessToken.current ?? await refresh();
      if (!token || revision !== epoch.current) return;
      const result = await apiRequest<{ user: User }>('/api/v1/me', {}, token);
      if (revision === epoch.current) setUser(result.user);
    } catch (error) {
      if (revision !== epoch.current) return;
      if (error instanceof ApiError && error.status === 401) {
        accessToken.current = null;
        await persist(null, ++epoch.current).catch(() => {
          setRestoreError('Could not clear the saved session. Try again.');
        });
      } else {
        setRestoreError('Could not restore your session. Check your connection and try again.');
      }
    } finally {
      setRestoring(false);
    }
  }, [persist, refresh]);

  useEffect(() => {
    let mounted = true;
    void Promise.resolve().then(async () => { if (mounted) await restore(); });
    return () => { mounted = false; };
  }, [restore]);

  const signIn = useCallback(async (credentials: Credentials) => {
    const revision = ++epoch.current;
    const pair = await apiRequest<TokenPair & { user: User }>('/api/v1/auth/login', { method: 'POST', body: credentials });
    await persist(pair.refreshToken, revision);
    if (revision !== epoch.current) return;
    accessToken.current = pair.accessToken;
    setUser(pair.user);
  }, [persist]);

  const signOut = useCallback(async () => {
    const revision = ++epoch.current;
    const token = await storageTail.current.then(readStoredToken).catch(() => null);
    await persist(null, revision);
    if (revision !== epoch.current) return;
    accessToken.current = null;
    setUser(null);
    if (token) {
      // Offline sign-out still removes the local session.
      void apiRequest<void>('/api/v1/auth/logout', { method: 'POST', body: { refreshToken: token } }).catch(() => {});
    }
  }, [persist]);

  const request = useCallback(async <T,>(path: `/api/v1/${string}`, options?: ApiOptions): Promise<T> => {
    const previous = accessToken.current;
    const revision = epoch.current;
    if (!previous) throw new ApiError('Please sign in again.', 401);
    try {
      return await apiRequest<T>(path, options, previous);
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 401 || revision !== epoch.current) throw error;
      const replacement = accessToken.current !== previous ? accessToken.current : await refresh();
      if (!replacement || revision !== epoch.current) throw error;
      return apiRequest<T>(path, options, replacement);
    }
  }, [refresh]);

  return (
    <AuthContext.Provider value={{ user, restoring, restoreError, restore, signIn, signOut, request }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const session = useContext(AuthContext);
  if (!session) throw new Error('AuthProvider is required');
  return session;
}
