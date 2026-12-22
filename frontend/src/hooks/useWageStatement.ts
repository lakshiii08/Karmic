import { useCallback, useEffect, useState } from 'react';
import { useAppData } from '../contexts/AppDataContext';
import { getWageStatement } from '../lib/api/wages';
import { ApiError } from '../lib/apiClient';
import { mapWageStatement } from '../lib/mappers';
import type { WageStatement } from '../types';

export interface WageStatementState {
  /** The server-computed statement for the requested worker and period, or null until it loads. */
  statement: WageStatement | null;
  /** True while there is nothing to show yet (first load, or after switching period). */
  isLoading: boolean;
  /** True while a newer copy is being fetched and the previous one is still displayed. */
  isRefreshing: boolean;
  error: string | null;
  /** When the displayed statement was last fetched from the server (epoch ms), or null. */
  fetchedAt: number | null;
  refresh: () => void;
}

/**
 * Loads a worker's wage statement for one inclusive date range from the
 * backend wage engine. It refetches whenever the period changes and whenever
 * AppData finishes a reload (`dataVersion`): after an attendance mark, a
 * deduction, a payment, the 30-second poll, or returning to the tab. That is
 * what keeps the Earnings figures current instead of a snapshot from sign-in.
 *
 * The frontend never computes pay: it only displays what the server returns.
 */
export function useWageStatement(workerId: string | undefined, periodStart: string | undefined, periodEnd: string | undefined): WageStatementState {
  const { dataVersion } = useAppData();
  const key = workerId && periodStart && periodEnd ? `${workerId}|${periodStart}|${periodEnd}` : null;

  const [loaded, setLoaded] = useState<{ key: string; statement: WageStatement; fetchedAt: number } | null>(null);
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null);
  const [inFlight, setInFlight] = useState(false);
  const [manualRefresh, setManualRefresh] = useState(0);

  useEffect(() => {
    if (!key || !workerId || !periodStart || !periodEnd) return;
    let cancelled = false;
    setInFlight(true);
    getWageStatement(workerId, periodStart, periodEnd)
      .then((wire) => {
        if (cancelled) return;
        setLoaded({ key, statement: mapWageStatement(wire), fetchedAt: Date.now() });
        setFailure(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message = err instanceof ApiError
          ? (err.isNetworkError ? 'Cannot reach the server. Check your connection.' : err.message)
          : 'Could not load your earnings.';
        setFailure({ key, message });
      })
      .finally(() => {
        if (!cancelled) setInFlight(false);
      });
    return () => {
      cancelled = true;
    };
  }, [key, workerId, periodStart, periodEnd, dataVersion, manualRefresh]);

  const refresh = useCallback(() => setManualRefresh((n) => n + 1), []);

  // Never show another period's figures while a different period loads.
  const current = loaded && loaded.key === key ? loaded : null;
  const statement = current ? current.statement : null;
  const error = failure && failure.key === key ? failure.message : null;

  return {
    statement,
    isLoading: inFlight && statement === null,
    isRefreshing: inFlight && statement !== null,
    error,
    fetchedAt: current ? current.fetchedAt : null,
    refresh,
  };
}
