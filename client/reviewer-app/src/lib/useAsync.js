import { useEffect, useState, useCallback } from "react";

/*
 * Minimal data hook so the scaffold stays dependency-light. For production,
 * swap this for @tanstack/react-query to get caching, retries, and background
 * refetch — the call sites (api.overview(), api.queue(), …) stay identical.
 */
export function useAsync(fn, deps = []) {
  const [state, setState] = useState({ data: null, loading: true, error: null });
  const run = useCallback(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    Promise.resolve(fn())
      .then((data) => alive && setState({ data, loading: false, error: null }))
      .catch((error) => alive && setState({ data: null, loading: false, error }));
    return () => (alive = false);
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(run, [run]);
  return { ...state, reload: run };
}
