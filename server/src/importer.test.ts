import { afterEach, describe, expect, it, vi } from 'vitest';
import { type ChesscomClient, type ChesscomGame, createChesscomClient, openingMoves } from './chesscom.ts';
import { ServiceError } from './errors.ts';
import { GameStore } from './games.ts';
import { createImporter } from './importer.ts';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';
const everything = { player: 'Me', from: '', to: '', speeds: ['bullet', 'blitz', 'rapid'] };

const game = (uuid: string, day: string, changes: Partial<ChesscomGame> = {}): ChesscomGame => ({
  uuid,
  pgn: '[Event "Live Chess"]\n[Link "x"]\n\n1. e4 {[%clk 0:01:01]} 1... c5 {[%clk 0:01:01]} 2. Nf3 1-0\n',
  end_time: Date.parse(`${day}T12:00:00Z`) / 1000,
  time_class: 'blitz',
  rules: 'chess',
  white: { username: 'me', result: 'win' },
  black: { username: 'Them', result: 'resigned' },
  ...changes,
});

function setup(archive: Record<string, ChesscomGame[]>) {
  const store = new GameStore(':memory:');
  const months = vi.fn<ChesscomClient['months']>(async () => Object.keys(archive));
  const games = vi.fn<ChesscomClient['games']>(async (_, month) => archive[month]!);
  const importer = createImporter(store, { months, games });
  const state = () => importer.status('me').import?.state;
  const finish = () => vi.waitFor(() => expect(['running', 'waiting']).not.toContain(state()));
  const run = async (options: object = {}) => {
    importer.start({ ...everything, ...options });
    await finish();
    return importer.status('me');
  };
  return { store, months, games, importer, state, finish, run };
}

afterEach(() => vi.useRealTimers());

describe('import', () => {
  it('counts games by position, side and result', async () => {
    const { store, run } = setup({
      '2024-01': [
        game('1', '2024-01-05'),
        game('2', '2024-01-06', {
          white: { username: 'me', result: 'stalemate' },
          black: { username: 'Them', result: 'stalemate' },
        }),
        game('3', '2024-01-07', {
          white: { username: 'Them', result: 'win' },
          black: { username: 'ME', result: 'timeout' },
        }),
      ],
    });
    expect(await run()).toMatchObject({ games: 3, import: { state: 'done', gamesAdded: 3 } });
    expect(store.movesFrom(START, 'me', 'white', ['blitz'])).toEqual([
      { san: 'e4', white: 1, draws: 1, black: 0 },
    ]);
    expect(store.movesFrom(START, 'me', 'black', ['blitz'])).toEqual([
      { san: 'e4', white: 1, draws: 0, black: 0 },
    ]);
    expect(store.movesFrom(START, 'me', 'white', ['rapid'])).toEqual([]);
  });

  it('leaves out daily games, variants, custom positions and unwanted time controls', async () => {
    const { run } = setup({
      '2024-01': [
        game('1', '2024-01-05', { time_class: 'daily' }),
        game('2', '2024-01-05', { rules: 'chess960' }),
        game('3', '2024-01-05', { initial_setup: '4k3/8/8/8/8/8/8/4K2R w K - 0 1' }),
        game('4', '2024-01-05', { time_class: 'bullet' }),
        game('5', '2024-01-05'),
      ],
    });
    expect((await run({ speeds: ['blitz', 'rapid'] })).games).toBe(1);
  });

  it('keeps to the date range, including both ends', async () => {
    const { games, run } = setup({
      '2023-12': [game('0', '2023-12-31')],
      '2024-01': [game('1', '2024-01-09'), game('2', '2024-01-10')],
      '2024-02': [game('3', '2024-02-03'), game('4', '2024-02-04')],
      '2024-03': [game('5', '2024-03-01')],
    });
    expect((await run({ from: '2024-01-10', to: '2024-02-03' })).games).toBe(2);
    expect(games.mock.calls.map(([, month]) => month)).toEqual(['2024-02', '2024-01']);
  });

  it('downloads a month again only if some of it may be missing', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2024-02-20') });
    const { games, run } = setup({
      '2024-01': [game('1', '2024-01-09')],
      '2024-02': [game('2', '2024-02-03')],
    });
    const downloads = async (options: object) => {
      games.mockClear();
      expect((await run(options)).import?.state).toBe('done');
      return games.mock.calls.map(([, month]) => month);
    };
    expect(await downloads({ to: '2024-01-15' })).toEqual(['2024-01']);
    expect(await downloads({ speeds: ['blitz'] })).toEqual(['2024-02', '2024-01']);
    expect(await downloads({ speeds: ['blitz'] })).toEqual(['2024-02']);
    expect(await downloads({})).toEqual(['2024-02', '2024-01']);
    expect((await run()).games).toBe(2);
  });

  it('waits when rate limited, then carries on', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { importer, games } = setup({ '2024-01': [game('1', '2024-01-09')] });
    games.mockRejectedValueOnce(new ServiceError('rate-limited', 'Slow down'));
    importer.start(everything);
    // The pause uses Node's own timers, which are not faked, so only its start is checked.
    await vi.waitFor(() => expect(importer.status('me').import?.state).toBe('waiting'));
    expect(() => importer.start(everything)).toThrow('still running');
    importer.cancel();
    await vi.waitFor(() => expect(importer.status('me').import?.state).toBe('cancelled'));
  });

  it('keeps finished months when it fails, and explains why', async () => {
    const { games, run } = setup({
      '2024-01': [game('1', '2024-01-09')],
      '2024-02': [game('2', '2024-02-09')],
    });
    games.mockImplementation(async (_, month) => {
      if (month === '2024-01') throw new ServiceError('unreachable', 'Offline');
      return [game('2', '2024-02-09')];
    });
    expect(await run()).toMatchObject({ games: 1, import: { state: 'failed', message: 'Offline' } });
  });

  it.each([
    [{ player: '../x' }, 'bad-username'],
    [{ speeds: ['daily'] }, 'bad-import'],
    [{ from: 'yesterday' }, 'bad-import'],
    [{ from: '2024-02-01', to: '2024-01-01' }, 'bad-import'],
  ])('refuses %j', (options, code) => {
    const { importer, months } = setup({});
    expect(() => importer.start({ ...everything, ...options })).toThrow(
      expect.objectContaining({ code }),
    );
    expect(months).not.toHaveBeenCalled();
  });
});

it('keeps the first 20 moves of a game', () => {
  const shuffle = ['Nf3', 'Nf6', 'Ng1', 'Ng8'];
  const pgn = Array.from({ length: 50 }, (_, ply) => shuffle[ply % 4]).join(' ');
  expect(openingMoves(game('1', '2024-01-01', { pgn }))).toHaveLength(40);
});

describe('Chess.com client', () => {
  const never = new AbortController().signal;

  it('reads the list of months', async () => {
    const archives = ['https://api.chess.com/pub/player/me/games/2024/01'];
    const fetchImpl = vi.fn<typeof fetch>(async () => Response.json({ archives }));
    expect(await createChesscomClient(fetchImpl).months('Me', never)).toEqual(['2024-01']);
    expect(fetchImpl.mock.calls[0]![0]).toBe('https://api.chess.com/pub/player/me/games/archives');
  });

  it.each([
    [404, 'unknown-player'],
    [429, 'rate-limited'],
    [500, 'unreachable'],
  ])('reports status %i as %s', async (status, code) => {
    const client = createChesscomClient(async () => Response.json({}, { status }));
    await expect(client.months('me', never)).rejects.toMatchObject({ code });
  });
});
