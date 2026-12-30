import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ExplorerFilter } from '../../shared/api.ts';
import { createLichessClient } from './lichess.ts';

const FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const filter: ExplorerFilter = { database: 'lichess', speeds: ['blitz', 'rapid'], ratings: ['1800'] };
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

describe('cloud eval', () => {
  it('reads scores and never sends the token', async () => {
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
