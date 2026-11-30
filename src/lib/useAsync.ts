import { useCallback, useEffect, useRef, useState } from 'react';

import { toAppError, type AppError } from '@/lib/errors';

export type AsyncState<T> =
  | { status: 'loading'; data: null; error: null }
  | { status: 'ready'; data: T; error: null }
  | { status: 'error'; data: null; error: AppError };

/**
 * Runs `loader` on mount (and on `reload`), exposing loading / ready / error with
 * a safe AppError. Ignores results that arrive after unmount or after a newer load.
 */
export function useAsync<T>(loader: () => Promise<T>): AsyncState<T> & { reload: () => void } {
  const [state, setState] = useState<AsyncState<T>>({ status: 'loading', data: null, error: null });
  const seq = useRef(0);
  const loaderRef = useRef(loader);
  useEffect(() => {
    loaderRef.current = loader;
  });

  // State is only set inside promise callbacks, never synchronously.
  const load = useCallback(() => {
    const mine = ++seq.current;
    loaderRef
      .current()
      .then((data) => {
        if (mine === seq.current) setState({ status: 'ready', data, error: null });
      })
      .catch((e: unknown) => {
        if (mine === seq.current) setState({ status: 'error', data: null, error: toAppError(e) });
      });
  }, []);

  useEffect(() => {
    const counter = seq;
    load();
    return () => {
      counter.current++; // ignore results after unmount
    };
  }, [load]);

  const reload = useCallback(() => {
    setState({ status: 'loading', data: null, error: null });
    load();
  }, [load]);

  return { ...state, reload };
}
