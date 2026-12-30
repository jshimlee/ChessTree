import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Cache } from './cache.ts';
import { ServiceError } from './errors.ts';
import { parseFilter } from './filter.ts';
import { GameStore, type ImportedGame } from './games.ts';
import type { CloudEval, LichessClient } from './lichess.ts';
import { toSan } from './position.ts';
import { createServices } from './services.ts';
import type { Engine } from './stockfish.ts';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const everything = parseFilter({});
const never = new AbortController().signal;
const line = (move: string) => ({ score: { cp: 10 }, uciMoves: [move] });
const three = { depth: 30, lines: ['e2e4', 'd2d4', 'c2c4'].map(line) };
const offline = () => Promise.reject(new ServiceError('unreachable', 'Offline'));

function setup(cloud: () => Promise<CloudEval | undefined>, cache = new Cache(':memory:')) {
  const explore = vi.fn<LichessClient['explore']>(async () => ({ opening: null, moves: [] }));
  const cloudEval = vi.fn<LichessClient['cloudEval']>(cloud);
  const analyze = vi.fn<Engine['analyze']>(async () => ({ ...three, depth: 18 }));
  const games = new GameStore(':memory:');
  const services = createServices(cache, { explore, cloudEval }, { analyze, close() {} }, games);
  return { ...services, games, exploreCalls: explore, cloudEval, analyze };
}

afterEach(() => vi.useRealTimers());

describe('evaluate', () => {
  it('uses the cloud first, then the cache', async () => {
    const { evaluate, cloudEval, analyze } = setup(async () => three);
    const result = await evaluate(START, never);
    expect(result).toMatchObject({ source: 'lichess', depth: 30 });
    expect(result.lines.map(({ moves }) => moves)).toEqual([['e4'], ['d4'], ['c4']]);
    // Move counters do not matter.
    expect(await evaluate(START.replace('0 1', '4 9'), never)).toEqual(result);
    expect(cloudEval).toHaveBeenCalledTimes(1);
    expect(analyze).not.toHaveBeenCalled();
  });

  it.each([
    ['has not seen the position', async () => undefined],
    ['has too few lines', async () => ({ depth: 50, lines: [line('e2e4')] })],
    ['is unavailable', offline],
  ])('falls back to Stockfish when the cloud %s, and caches that', async (_, cloud) => {
    const { evaluate, analyze } = setup(cloud);
    expect(await evaluate(START, never)).toMatchObject({ source: 'stockfish', depth: 18 });
    await evaluate(START, never);
    expect(analyze).toHaveBeenCalledTimes(1);
  });

  it('asks the cloud again if it was unavailable, without repeating the local analysis', async () => {
    const { evaluate, cloudEval, analyze } = setup(offline);
    await evaluate(START, never);
    expect(await evaluate(START, never)).toMatchObject({ source: 'stockfish' });
    expect(cloudEval).toHaveBeenCalledTimes(2);
    expect(analyze).toHaveBeenCalledTimes(1);

    cloudEval.mockResolvedValue(three);
    expect(await evaluate(START, never)).toMatchObject({ source: 'lichess' });
    await evaluate(START, never);
    expect(cloudEval).toHaveBeenCalledTimes(3);
  });

  it('remembers for a month that the cloud lacks a position', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { evaluate, cloudEval } = setup(async () => undefined);
    await evaluate(START, never);
    await evaluate(START, never);
    expect(cloudEval).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(31 * 24 * 60 * 60 * 1000);
    await evaluate(START, never);
    expect(cloudEval).toHaveBeenCalledTimes(2);
  });

  it('does not start Stockfish for a request that was abandoned', async () => {
    const { evaluate, analyze } = setup(() => Promise.reject(new DOMException('', 'AbortError')));
    await expect(evaluate(START, never)).rejects.toThrow();
    expect(analyze).not.toHaveBeenCalled();
  });

  it('asks for no more lines than there are legal moves', async () => {
    const { evaluate, cloudEval } = setup(async () => ({ depth: 9, lines: [line('h8g8')] }));
    await evaluate('7k/8/5K2/8/8/8/8/R7 b - - 0 1', never);
    expect(cloudEval.mock.calls[0]![1]).toBe(1 + 1);
  });

  it('rejects finished games and invalid positions', async () => {
    const { evaluate } = setup(offline);
    const mate = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';
    await expect(evaluate(mate, never)).rejects.toMatchObject({ code: 'game-over' });
    for (const fen of [undefined, '', `${START}\nquit`]) {
      await expect(evaluate(fen, never)).rejects.toMatchObject({ code: 'bad-position' });
    }
  });
});

describe('explore', () => {
  it('caches results, refreshes old ones, and keeps them if Lichess is down', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { explore, exploreCalls } = setup(offline);
    await explore(START, everything, never);
    await explore(START, everything, never);
    expect(exploreCalls).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(31 * 24 * 60 * 60 * 1000);
    exploreCalls.mockImplementation(offline);
    await expect(explore(START, everything, never)).resolves.toEqual({ opening: null, moves: [] });
    expect(exploreCalls).toHaveBeenCalledTimes(2);
  });
});

describe('player games', () => {
  const player = parseFilter({ database: 'player', lichessPlayer: 'Someone' });

  it('are cached for an hour, but not while Lichess is still collecting them', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { explore, exploreCalls } = setup(offline);
    exploreCalls.mockResolvedValueOnce({ opening: null, moves: [], indexing: true });
    await explore(START, player, never);
    await explore(START, player, never);
    await explore(START, { ...player, lichessPlayer: 'SOMEONE' }, never);
    expect(exploreCalls).toHaveBeenCalledTimes(2);
    await explore(START, { ...player, side: 'black' }, never);
    expect(exploreCalls).toHaveBeenCalledTimes(3);
    vi.advanceTimersByTime(61 * 60 * 1000);
    await explore(START, player, never);
    expect(exploreCalls).toHaveBeenCalledTimes(4);
  });

  it('add imported Chess.com games to those from Lichess, or stand in for them', async () => {
    const { explore, exploreCalls, games } = setup(offline);
    const position = START.split(' ').slice(0, 4).join(' ');
    const game = (id: string, san: string): ImportedGame => ({
      id,
      side: 'white',
      speed: 'blitz',
      winner: 'white',
      moves: [{ position, san }],
    });
    games.add('Me', [game('1', 'e4'), game('2', 'd4'), game('3', 'd4')]);
    exploreCalls.mockResolvedValueOnce({
      opening: null,
      moves: [{ san: 'e4', white: 1, draws: 2, black: 3 }],
    });
    const query = { ...player, chesscomPlayer: 'me' };
    expect((await explore(START, query, never)).moves).toEqual([
      { san: 'e4', white: 2, draws: 2, black: 3 },
      { san: 'd4', white: 2, draws: 0, black: 0 },
    ]);

    exploreCalls.mockImplementation(offline);
    const alone = await explore(START, { ...query, lichessPlayer: 'other' }, never);
    expect(alone.moves.map(({ san }) => san)).toEqual(['d4', 'e4']);
    expect(alone.notice).toContain('Offline');

    exploreCalls.mockClear();
    const chesscomOnly = await explore(START, { ...query, lichessPlayer: '' }, never);
    expect(chesscomOnly).toEqual({ opening: null, moves: alone.moves });
    expect(exploreCalls).not.toHaveBeenCalled();
  });

  it.each(['', 'a', 'no spaces', 'x&color=white'])('need a possible username, not "%s"', async (name) => {
    const { explore, exploreCalls } = setup(offline);
    const query = parseFilter({ database: 'player', lichessPlayer: name });
    await expect(explore(START, query, never)).rejects.toMatchObject({ code: 'bad-username' });
    expect(exploreCalls).not.toHaveBeenCalled();
  });
});

describe('filters', () => {
  it('are cached separately, unless they count the same games', async () => {
    const { explore, exploreCalls } = setup(offline);
    const filters = [
      { speeds: 'blitz,rapid' },
      { speeds: 'rapid,blitz' },
      { speeds: 'blitz' },
      { database: 'masters', speeds: 'blitz' },
      { database: 'masters' },
    ];
    for (const filter of filters) await explore(START, parseFilter(filter), never);
    expect(exploreCalls).toHaveBeenCalledTimes(3);
  });

  it('ignore unknown values', () => {
    expect(parseFilter({ database: '../x', speeds: 'blitz,evil', ratings: '7' })).toEqual({
      ...everything,
      speeds: ['blitz'],
    });
  });
});

describe('Cache', () => {
  it('survives a restart', () => {
    const folder = mkdtempSync(join(tmpdir(), 'cache-test-'));
    try {
      const path = join(folder, 'nested', 'cache.sqlite');
      const first = new Cache(path);
      first.set('engine', 'a', { depth: 1 });
      first.close();
      const second = new Cache(path);
      expect(second.get('engine', 'a')?.value).toEqual({ depth: 1 });
      expect(second.get('explorer', 'a')).toBeUndefined();
      second.close();
    } finally {
      rmSync(folder, { recursive: true });
    }
  });
});

describe('toSan', () => {
  it('understands both ways of writing castling', () => {
    const fen = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
    expect(toSan(fen, ['e1h1', 'e8a8'])).toEqual(['O-O', 'O-O-O']);
    expect(toSan(fen, ['e1g1', 'e8c8'])).toEqual(['O-O', 'O-O-O']);
  });

  it('does not mistake a rook move for castling', () => {
    expect(toSan('4k3/8/8/8/8/8/K7/4R3 w - - 0 1', ['e1h1'])).toEqual(['Rh1']);
  });
});
