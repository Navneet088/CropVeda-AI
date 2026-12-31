import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../lib/api.js';

/**
 * Load one analysis by id, or the latest "active" one (latest draft, else the
 * latest test) when no id is given.
 */
export function useActiveAnalysis(analysisId) {
  const [state, setState] = useState({ loading: true, error: null, analysis: null });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState({ loading: true, error: null, analysis: null });
    const path = analysisId ? `/analyses/${analysisId}` : '/analyses/active';
    apiRequest(path, { signal: controller.signal })
      .then((data) => {
        setState({ loading: false, error: null, analysis: data.analysis || null });
      })
      .catch((error) => {
        if (error?.name === 'AbortError') return;
        setState({ loading: false, error, analysis: null });
      });
    return () => controller.abort();
  }, [analysisId, reloadKey]);

  const setAnalysis = useCallback((analysis) => {
    setState((previous) => ({ ...previous, analysis, error: null }));
  }, []);

  const reload = useCallback(() => {
    setReloadKey((key) => key + 1);
  }, []);

  return { ...state, setAnalysis, reload };
}
