import { useState, useEffect, useRef, useCallback } from "react";

/**
 * Hook that automatically retries fetching data when the result is empty.
 * Useful after backend restart when caches are still warming up.
 *
 * Uses exponential backoff: 3s, 6s, 12s, 24s, 48s (max 5 retries).
 */
export function useAutoReload<T>(
  fetchFn: () => Promise<T>,
  isEmpty: (data: T) => boolean,
  deps: unknown[] = [],
  { maxRetries = 5, baseDelay = 3000 } = {},
) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const retryRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  const doFetch = useCallback(async () => {
    try {
      const result = await fetchFn();
      if (!mountedRef.current) return;
      setData(result);
      setLoading(false);

      if (isEmpty(result) && retryRef.current < maxRetries) {
        const delay = baseDelay * Math.pow(2, retryRef.current);
        retryRef.current += 1;
        timerRef.current = setTimeout(() => {
          if (mountedRef.current) doFetch();
        }, delay);
      } else {
        retryRef.current = 0;
      }
    } catch {
      if (!mountedRef.current) return;
      setLoading(false);
      if (retryRef.current < maxRetries) {
        const delay = baseDelay * Math.pow(2, retryRef.current);
        retryRef.current += 1;
        timerRef.current = setTimeout(() => {
          if (mountedRef.current) doFetch();
        }, delay);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    mountedRef.current = true;
    retryRef.current = 0;
    setLoading(true);
    doFetch();

    return () => {
      mountedRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [doFetch]);

  return { data, loading };
}
