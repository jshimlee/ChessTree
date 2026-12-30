import { useEffect, useState } from 'react';
import type { ErrorResult } from '../../../shared/api.ts';
import { keyToFen } from '../core/position.ts';
import type { PositionKey } from '../core/types.ts';

/** Skips positions the user only passes through. */
const SETTLE_MS = 250;
/** Between requests for a result that is still growing. */
const REFRESH_MS = 2000;

export type PositionData<T> =
  | { status: 'loading' }
  | { status: 'ready'; data: T }
  | { status: 'failed'; message: string };

const loading = { status: 'loading' } as const;

/**
 * Loads something about a position from the server, and `retry` to ask again.
 * `options` are extra query parameters, already encoded.
 * Asks again by itself while the server says it is still indexing.
 */
export function usePositionData<T>(
  endpoint: 'explorer' | 'engine',
  position: PositionKey,
  options = '',
): [PositionData<T>, retry: () => void] {
  const fen = new URLSearchParams({ fen: keyToFen(position) });
  const url = `/api/${endpoint}?${fen}&${options}`;
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ url: string; data: PositionData<T> }>();

  useEffect(() => {
    const controller = new AbortController();
    let timer = setTimeout(refresh, SETTLE_MS);
    async function refresh() {
      const data = await load<T>(url, controller.signal);
      if (controller.signal.aborted) return;
      setResult({ url, data });
      if (data.status === 'ready' && isIndexing(data.data)) timer = setTimeout(refresh, REFRESH_MS);
    }
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [url, attempt]);

  const retry = () => {
    setResult(undefined);
    setAttempt((count) => count + 1);
  };
  // Never show one position's result while another is on the board.
  return [result?.url === url ? result.data : loading, retry];
}

const isIndexing = (data: unknown) => (data as { indexing?: boolean }).indexing === true;

async function load<T>(url: string, signal: AbortSignal): Promise<PositionData<T>> {
  try {
    const response = await fetch(url, { signal });
    const body: unknown = await response.json();
    if (response.ok) return { status: 'ready', data: body as T };
    return { status: 'failed', message: (body as ErrorResult).message };
  } catch {
    // Without a server, the dev proxy answers with something other than JSON.
    return { status: 'failed', message: 'The ChessTree server is not answering. Is it running?' };
  }
}
