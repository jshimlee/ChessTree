import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ExplorerQuery } from '../../shared/api.ts';
import { createLichessClient } from './lichess.ts';

const FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const filter: ExplorerQuery = {
  database: 'lichess',
  speeds: ['blitz', 'rapid'],
  ratings: ['1800'],
  lichessPlayer: 'Someone',
  chesscomPlayer: '',
  side: 'black',
};
const never = new AbortController().signal;

const answering = (status: number, body: unknown = {}) =>
  vi.fn<typeof fetch>(async () => Response.json(body, { status }));

afterEach(() => vi.useRealTimers());

describe('explorer', () => {
  it('sends the token and keeps only what the app uses', async () => {
    const move = { uci: 'e2e4', san: 'e4', white: 5, draws: 1, black: 4, averageRating: 1500 };
    const fetchImpl = answering(200, { opening: null, moves: [move], white: 5, topGames: [] });
    const result = await createLichessClient('abc', fetchImpl).explore(FEN, filter, never);
    expect(result).toEqual({ opening: null, moves: [{ san: 'e4', white: 5, draws: 1, black: 4 }] });
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(new URL(String(url)).searchParams.get('fen')).toBe(FEN);
    expect(new Headers(init!.headers).get('Authorization')).toBe('Bearer abc');
  });

  it('asks for the chosen games', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => Response.json({ opening: null, moves: [] }));
    const client = createLichessClient('abc', fetchImpl);
    await client.explore(FEN, filter, never);
    await client.explore(FEN, { ...filter, database: 'masters' }, never);
    const [lichess, masters] = fetchImpl.mock.calls.map(([url]) => new URL(String(url)));
    expect(lichess!.pathname).toBe('/lichess');
    expect(lichess!.searchParams.get('speeds')).toBe('blitz,rapid');
    expect(lichess!.searchParams.get('ratings')).toBe('1800');
    expect(masters!.pathname).toBe('/masters');
    expect(masters!.searchParams.has('speeds')).toBe(false);
  });

  it('does not contact Lichess without a token', async () => {
    const fetchImpl = answering(200);
    await expect(createLichessClient(undefined, fetchImpl).explore(FEN, filter, never)).rejects.toMatchObject(
      { code: 'token-missing' },
    );
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it.each([
    [401, 'token-rejected'],
    [500, 'unreachable'],
    [429, 'rate-limited'],
  ])('reports status %i as %s', async (status, code) => {
    const client = createLichessClient('abc', answering(status));
    await expect(client.explore(FEN, filter, never)).rejects.toMatchObject({ code });
  });

  it('reports a network failure', async () => {
    const client = createLichessClient('abc', async () => Promise.reject(new TypeError('offline')));
    await expect(client.explore(FEN, filter, never)).rejects.toMatchObject({ code: 'unreachable' });
  });

  it('waits a minute after being rate limited, without blocking the other host', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const fetchImpl = answering(429);
    const client = createLichessClient('abc', fetchImpl);
    await expect(client.explore(FEN, filter, never)).rejects.toMatchObject({ code: 'rate-limited' });
    await expect(client.explore(FEN, filter, never)).rejects.toMatchObject({ code: 'rate-limited' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    fetchImpl.mockImplementation(async () => Response.json({ opening: null, moves: [], pvs: [] }));
    await client.cloudEval(FEN, 3, never);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(61_000);
    await expect(client.explore(FEN, filter, never)).resolves.toEqual({ opening: null, moves: [] });
  });
});

describe('player games', () => {
  const player: ExplorerQuery = { ...filter, database: 'player' };
  const line = (white: number) =>
    `${JSON.stringify({ opening: null, moves: [{ san: 'e4', white, draws: 0, black: 0 }] })}\n`;

  /** Sends the chunks, then ends or stays open. */
  const streaming = (chunks: string[], ends: boolean) => {
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array<ArrayBuffer>>({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk));
        if (ends) controller.close();
      },
      cancel,
    });
    return { cancel, fetchImpl: vi.fn<typeof fetch>(async () => new Response(body)) };
  };

  it('asks for one side of one player and keeps the last result', async () => {
    const last = line(7);
    const { fetchImpl } = streaming([line(1), '\n', last.slice(0, 9), last.slice(9), '\n'], true);
    const result = await createLichessClient('abc', fetchImpl).explore(FEN, player, never);
    expect(result).toEqual({ opening: null, moves: [{ san: 'e4', white: 7, draws: 0, black: 0 }] });
    const url = new URL(String(fetchImpl.mock.calls[0]![0]));
    expect(url.pathname).toBe('/player');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      player: 'Someone',
      color: 'black',
      speeds: 'blitz,rapid',
    });
    expect(url.searchParams.has('ratings')).toBe(false);
  });

  it('stops listening to a long collection and says it is not finished', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { fetchImpl, cancel } = streaming([line(2), '{"half'], false);
    const pending = createLichessClient('abc', fetchImpl).explore(FEN, player, never);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(await pending).toMatchObject({ indexing: true, moves: [{ white: 2 }] });
    expect(cancel).toHaveBeenCalled();
  });

  it('explains a full queue', async () => {
    const client = createLichessClient('abc', answering(503));
    await expect(client.explore(FEN, player, never)).rejects.toMatchObject({ code: 'rate-limited' });
  });
});

describe('cloud eval', () => {
  it('reads scores, and sends the token for a daily limit of its own', async () => {
    const pvs = [{ moves: 'e2e4 e7e5', cp: 20 }, { moves: 'd2d4', mate: -3 }];
    const fetchImpl = answering(200, { depth: 40, pvs });
    const result = await createLichessClient('abc', fetchImpl).cloudEval(FEN, 3, never);
    expect(result).toEqual({
      depth: 40,
      lines: [
        { score: { cp: 20 }, uciMoves: ['e2e4', 'e7e5'] },
        { score: { mate: -3 }, uciMoves: ['d2d4'] },
      ],
    });
    expect(new Headers(fetchImpl.mock.calls[0]![1]!.headers).get('Authorization')).toBe('Bearer abc');
  });

  it('works without a token', async () => {
    const fetchImpl = answering(200, { depth: 1, pvs: [] });
    await createLichessClient(undefined, fetchImpl).cloudEval(FEN, 3, never);
    expect(new Headers(fetchImpl.mock.calls[0]![1]!.headers).has('Authorization')).toBe(false);
  });

  it('returns nothing for an unknown position', async () => {
    const client = createLichessClient(undefined, answering(404));
    await expect(client.cloudEval(FEN, 3, never)).resolves.toBeUndefined();
  });
});

it('sends one request at a time and skips those no longer wanted', async () => {
  let active = 0;
  const fetchImpl = vi.fn<typeof fetch>(async () => {
    expect(++active).toBe(1);
    await new Promise((resolve) => setTimeout(resolve, 5));
    active--;
    return Response.json({ depth: 1, pvs: [] });
  });
  const client = createLichessClient(undefined, fetchImpl);
  const abandoned = new AbortController();
  const requests = [
    client.cloudEval(FEN, 3, never),
    client.cloudEval(FEN, 3, abandoned.signal),
    client.cloudEval(FEN, 3, never),
  ];
  abandoned.abort();
  const results = await Promise.allSettled(requests);
  expect(results.map((result) => result.status)).toEqual(['fulfilled', 'rejected', 'fulfilled']);
  expect(fetchImpl).toHaveBeenCalledTimes(2);
});
