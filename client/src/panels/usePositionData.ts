import { useEffect, useState } from 'react';
import type { ErrorResult } from '../../../shared/api.ts';
import { keyToFen } from '../core/position.ts';
import type { PositionKey } from '../core/types.ts';

/** Skips positions the user only passes through. */
const SETTLE_MS = 250;

export type PositionData<T> =
  | { status: 'loading' }
  | { status: 'ready'; data: T }
  | { status: 'failed'; message: string };

const loading = { status: 'loading' } as const;

/** Loads something about a position from the server, and `retry` to ask again. */
export function usePositionData<T>(
  endpoint: 'explorer' | 'engine',
  position: PositionKey,
): [PositionData<T>, retry: () => void] {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ position: PositionKey; data: PositionData<T> }>();

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const data = await load<T>(endpoint, position, controller.signal);
      if (!controller.signal.aborted) setResult({ position, data });
    }, SETTLE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [endpoint, position, attempt]);

  const retry = () => {
    setResult(undefined);
    setAttempt((count) => count + 1);
  };
  // Never show one position's result while another is on the board.
  return [result?.position === position ? result.data : loading, retry];
}

async function load<T>(
  endpoint: string,
  position: PositionKey,
  signal: AbortSignal,
): Promise<PositionData<T>> {
  try {
    const query = new URLSearchParams({ fen: keyToFen(position) });
    const response = await fetch(`/api/${endpoint}?${query}`, { signal });
    const body: unknown = await response.json();
    if (response.ok) return { status: 'ready', data: body as T };
    return { status: 'failed', message: (body as ErrorResult).message };
  } catch {
    // Without a server, the dev proxy answers with something other than JSON.
    return { status: 'failed', message: 'The ChessTree server is not answering. Is it running?' };
  }
}
