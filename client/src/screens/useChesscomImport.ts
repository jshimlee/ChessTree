import { useCallback, useEffect, useState } from 'react';
import type { ChesscomStatus, ErrorResult, ImportOptions } from '../../../shared/api.ts';

const POLL_MS = 1000;

/** The import runs on the server, so it carries on when the user leaves this screen. */
export function useChesscomImport(player: string) {
  const [status, setStatus] = useState<ChesscomStatus>();
  const [error, setError] = useState<string>();

  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const query = new URLSearchParams({ player });
        const next = await send<ChesscomStatus>(`/api/chesscom?${query}`, { signal });
        if (signal?.aborted) return;
        setStatus(next);
        setError(undefined);
      } catch (error) {
        if (!signal?.aborted) setError((error as Error).message);
      }
    },
    [player],
  );

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      await refresh(controller.signal);
      if (!controller.signal.aborted) timer = setTimeout(poll, POLL_MS);
    }
    void poll();
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [refresh]);

  async function post(path: string, body: unknown) {
    try {
      await send(`/api/chesscom/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      await refresh();
    } catch (error) {
      setError((error as Error).message);
    }
  }

  return {
    status,
    error,
    start: (options: ImportOptions) => post('import', options),
    cancel: () => post('cancel', {}),
  };
}

async function send<T>(url: string, init: RequestInit): Promise<T> {
  let response: Response;
  let body: unknown;
  try {
    response = await fetch(url, init);
    body = await response.json();
  } catch {
    throw new Error('The ChessTree server is not answering. Is it running?');
  }
  if (!response.ok) throw new Error((body as ErrorResult).message);
  return body as T;
}
