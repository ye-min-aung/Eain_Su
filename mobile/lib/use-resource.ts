import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

type State<T> = { key: string; data: T | null; error: string | null; loading: boolean };

export function useResource<T>(key: string | null, load: () => Promise<T>) {
  const [state, setState] = useState<State<T> | null>(null);
  const latest = useRef(0);

  const reload = useCallback(async () => {
    if (!key) return;
    const revision = ++latest.current;
    setState((prior) => ({ key, data: prior?.key === key ? prior.data : null, error: null, loading: true }));
    try {
      const data = await load();
      if (revision === latest.current) setState({ key, data, error: null, loading: false });
    } catch (error) {
      if (revision === latest.current) {
        setState((prior) => ({ key, data: prior?.key === key ? prior.data : null,
          error: error instanceof Error ? error.message : 'Something went wrong. Try again.', loading: false }));
      }
    }
  }, [key, load]);

  useFocusEffect(useCallback(() => {
    let focused = true;
    void Promise.resolve().then(async () => { if (focused) await reload(); });
    return () => { focused = false; latest.current += 1; };
  }, [reload]));

  const visible = state?.key === key ? state : null;
  return { data: visible?.data ?? null, error: visible?.error ?? null, loading: visible?.loading ?? Boolean(key), reload };
}
