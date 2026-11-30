import { useCallback, useEffect, useRef } from 'react';

type Poll<T> = {
  load: () => Promise<T>;
  apply: (data: T) => void;
  fail: (error: unknown) => void;
  ms: number;
  enabled?: boolean;
};

/**
 * Load now, then every `ms` while the page is visible and online.
 *
 * A tick never starts while a load is still running, so a waking free host does not collect a
 * queue of requests. Only the newest answer is applied: a slow poll that lands after an
 * action's own reload, or after `settle` with a fresher answer, cannot put the old state back.
 */
export function usePoll<T>({ load, apply, fail, ms, enabled = true }: Poll<T>) {
  const latest = useRef({ load, apply, fail });
  useEffect(() => {
    latest.current = { load, apply, fail };
  });
  const seq = useRef(0);
  const running = useRef(false);

  const reload = useCallback(async () => {
    const id = ++seq.current;
    running.current = true;
    try {
      const data = await latest.current.load();
      if (id === seq.current) latest.current.apply(data);
    } catch (error) {
      if (id === seq.current) latest.current.fail(error);
    } finally {
      if (id === seq.current) running.current = false;
    }
  }, []);

  /** Use an answer the page already has (an action's response); older loads are dropped. */
  const settle = useCallback((data: T) => {
    seq.current++;
    running.current = false;
    latest.current.apply(data);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void reload();
    const timer = setInterval(() => {
      if (navigator.onLine && !document.hidden && !running.current) void reload();
    }, ms);
    return () => {
      clearInterval(timer);
      // Answers that arrive after the page stopped polling are dropped.
      seq.current++;
      running.current = false;
    };
  }, [reload, ms, enabled]);

  return { reload, settle };
}
