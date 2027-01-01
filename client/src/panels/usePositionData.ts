import { useEffect, useState } from 'react';
import type { ErrorCode, ErrorResult } from '../../../shared/api.ts';
import { keyToFen } from '../core/position.ts';
import type { PositionKey } from '../core/types.ts';

/** Skips positions the user only passes through. */
const SETTLE_MS = 250;
/** Between requests for a result that is still growing. */
const REFRESH_MS = 2000;

export type PositionData<T> =
  | { status: 'loading' }
  | LoadedData<T>;

type LoadedData<T> =
  | { status: 'ready'; data: T }
  /** There is no code when the server did not answer. */
  | { status: 'failed'; message: string; code?: ErrorCode };

const loading = { status: 'loading' } as const;

type Endpoint = 'explorer' | 'engine';

/** `options` are extra query parameters, already encoded. */
export function positionUrl(endpoint: Endpoint, position: PositionKey, options: string): string {
  return `/api/${endpoint}?${new URLSearchParams({ fen: keyToFen(position) })}&${options}`;
}

/**
 * Loads something about a position from the server, and `retry` to ask again.
 * `options` are extra query parameters, already encoded.
 * Asks again by itself while the server says it is still indexing.
 */
export function usePositionData<T>(
  endpoint: Endpoint,
  position: PositionKey,
  options = '',
): [PositionData<T>, retry: () => void] {
  const url = positionUrl(endpoint, position, options);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ url: string; data: PositionData<T> }>();

  useEffect(() => {
    const controller = new AbortController();
    let timer = setTimeout(refresh, SETTLE_MS);
    async function refresh() {
      const data = await loadPositionData<T>(url, controller.signal);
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

export async function loadPositionData<T>(
  url: string,
  signal: AbortSignal,
): Promise<LoadedData<T>> {
  try {
    const response = await fetch(url, { signal });
    const body: unknown = await response.json();
    if (response.ok) return { status: 'ready', data: body as T };
    const { code, message } = body as ErrorResult;
    return { status: 'failed', message, code };
  } catch {
    // Without a server, the dev proxy answers with something other than JSON.
    return { status: 'failed', message: 'The ChessTree server is not answering. Is it running?' };
  }
}
