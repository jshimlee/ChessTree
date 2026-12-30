import { afterAll, describe, expect, it } from 'vitest';
import { createStockfish, fromWhite, parseInfo } from './stockfish.ts';

const never = new AbortController().signal;

describe('parseInfo', () => {
  it('reads scores and moves', () => {
    expect(
      parseInfo('info depth 16 seldepth 23 multipv 2 score cp -40 nodes 1 nps 2 time 3 pv c7c5 g1f3'),
    ).toEqual({ depth: 16, line: 2, score: { cp: -40 }, uciMoves: ['c7c5', 'g1f3'] });
    expect(parseInfo('info depth 5 seldepth 6 multipv 1 score mate -2 nodes 1 pv a1a2')?.score).toEqual(
      { mate: -2 },
    );
  });

  it('ignores bounds and other output', () => {
    expect(parseInfo('info depth 9 multipv 1 score cp 40 lowerbound nodes 1 pv e2e4')).toBeUndefined();
    expect(parseInfo('info depth 9 currmove e2e4 currmovenumber 1')).toBeUndefined();
    expect(parseInfo('bestmove e2e4')).toBeUndefined();
  });
});

it('reports scores from White’s point of view', () => {
  expect(fromWhite({ cp: 30 }, true)).toEqual({ cp: -30 });
  expect(fromWhite({ cp: 0 }, true)).toEqual({ cp: 0 });
  expect(fromWhite({ mate: 2 }, true)).toEqual({ mate: -2 });
  expect(fromWhite({ cp: 30 }, false)).toEqual({ cp: 30 });
});

describe('the bundled engine', { timeout: 30_000 }, () => {
  const engine = createStockfish({ depth: 8, milliseconds: 5000 });
  afterAll(() => engine.close());

  it('finds a mate for Black and scores it as negative', async () => {
    const fen = 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2';
    const { lines } = await engine.analyze(fen, 3, never);
    expect(lines).toHaveLength(3);
    expect(lines[0]).toEqual({ score: { mate: -1 }, uciMoves: ['d8h4'] });
  });

  it('stops when the request is abandoned and stays usable', async () => {
    const deep = createStockfish({ depth: 60, milliseconds: 2000 });
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    try {
      const abandoned = new AbortController();
      const analysis = deep.analyze(start, 3, abandoned.signal);
      setTimeout(() => abandoned.abort(), 700);
      await expect(analysis).rejects.toMatchObject({ name: 'AbortError' });
      expect((await deep.analyze(start, 2, never)).lines).toHaveLength(2);
    } finally {
      deep.close();
    }
  });

  it('reports a missing binary', async () => {
    const missing = createStockfish({ depth: 1, milliseconds: 100 }, '/nonexistent/stockfish');
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    await expect(missing.analyze(start, 1, never)).rejects.toMatchObject({ code: 'engine-failed' });
  });
});
