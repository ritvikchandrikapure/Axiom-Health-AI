import { useCallback, useEffect, useRef, useState } from 'react';
import { getErrorMessage } from '../lib/api.js';

/** Loads data with loading / error / refetch. Stale responses from superseded requests are ignored. */
export function useAsync(fn, deps = []) {
  const [state, setState] = useState({ data: null, loading: true, error: null });
  const seq = useRef(0);
  const pending = useRef(false);
  const run = useCallback(async (background = false) => {
    if (background === true && pending.current) return;
    pending.current = true;
    const id = ++seq.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await fn();
      if (id === seq.current) setState({ data, loading: false, error: null });
    } catch (err) {
      if (id === seq.current) setState({ data: null, loading: false, error: getErrorMessage(err) });
    } finally { if (id === seq.current) pending.current = false; }
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { run(); return () => { seq.current++; pending.current = false; }; }, [run]);
  const poll = useCallback(() => run(true), [run]);
  return { ...state, refetch: run, poll };
}
