import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { exportPgn } from './pgnExport.ts';
import { importPgn, PgnError } from './pgnImport.ts';
import { keyToFen, playMove, START_KEY } from './position.ts';
import { addLine, createRepertoire } from './repertoire.ts';
import { contents, keyAfter, withLines } from './testing.ts';
import type { RepertoireMove, Repertoire } from './types.ts';

const empty = createRepertoire('Test', 'white');

function expectRoundTrip(repertoire: Repertoire) {
  const imported = importPgn(exportPgn(repertoire));
  expect(contents(imported.graph)).toEqual(contents(repertoire));
  expect(imported.name).toBe(repertoire.name);
  expect(imported.side).toBe(repertoire.side);
}

describe('PGN round trip', () => {
  it.each<[string, string[]]>([
    ['variations for both sides', ['e4 e5 Nf3 Nc6 Bb5', 'e4 e5 Nf3 Nf6', 'e4 c5 Nf3', 'd4 d5 c4']],
    ['a transposition', ['d4 Nf6 c4 e6 Nc3', 'c4 Nf6 d4 g6', 'c4 e6 d4 Nf6']],
    ['a loop to the start', ['Nf3 Nf6 Ng1 Ng8', 'Nf3 Nf6 Ng1 d5']],
    ['a loop within a line', ['e4 e5 Nf3 Nf6 Ng1 Ng8', 'e4 e5 Nf3 Nc6']],
    ['castling and en passant', ['e4 e5 Nf3 Nc6 Bc4 Bc5 O-O', 'e4 a6 e5 d5 exd6']],
    ['promotions', ['a4 b5 axb5 a6 bxa6 Bb7 axb7 Nc6 bxa8=Q', 'a4 b5 axb5 a6 bxa6 Bb7 axb7 Nc6 bxa8=N']],
  ])('keeps %s', (_, lines) => expectRoundTrip(withLines(empty, ...lines)));

  it('keeps an empty repertoire', () => expectRoundTrip(empty));

  it('keeps the name and side', () => {
    expectRoundTrip(withLines(createRepertoire('My "best" \\ [Dutch] {f5}', 'black'), 'd4 f5'));
  });

  it('keeps dense random graphs', () => {
    let seed = 1;
    const random = (limit: number) => {
      seed = (seed * 48271) % 2147483647;
      return seed % limit;
    };
    // Knight moves transpose and loop constantly.
    for (let graph = 0; graph < 10; graph++) {
      let repertoire = empty;
      for (let i = 0; i < 25; i++) {
        const moves: RepertoireMove[] = [];
        let position = START_KEY;
        for (let ply = 0; ply < 8; ply++) {
          const options = new Chess(keyToFen(position)).moves().filter((san) => /^N[a-h][1-8]$/.test(san));
          const move = playMove(position, options[random(options.length)]!)!;
          moves.push(move);
          position = move.to;
        }
        repertoire = addLine(repertoire, moves);
      }
      expect(repertoire.moves.size).toBeGreaterThan(repertoire.positions.size);
      expectRoundTrip(repertoire);
    }
  });
});

describe('exportPgn', () => {
  it('writes standard movetext', () => {
    const pgn = exportPgn(withLines(empty, 'e4 e5 Nf3', 'e4 c5', 'd4'));
    expect(pgn).toContain('\n\n1. e4 (1. d4) 1... e5 (1... c5) 2. Nf3 *\n');
  });
});

describe('importPgn', () => {
  it('reads comments, glyphs, nested variations and zero castling', () => {
    const { graph } = importPgn(`\uFEFF[Event "?"]
% escaped line ( with junk
1.e4! {best (by test)} e5 $1 2. Nf3 ; rest of line )
2...Nc6 (2...Nf6 3.Nxe5 (3. d4) 3...d6) 3. Bc4 Bc5 4. 0-0 1/2-1/2`);
    expect(contents(graph)).toEqual(
      contents(
        withLines(empty, 'e4 e5 Nf3 Nc6 Bc4 Bc5 O-O', 'e4 e5 Nf3 Nf6 Nxe5 d6', 'e4 e5 Nf3 Nf6 d4'),
      ),
    );
  });

  it('merges several games', () => {
    const { graph, name } = importPgn('[Event "A"]\n1. d4 Nf6 2. c4 1-0\n\n[Event "B"]\n1. c4 Nf6 2. d4 *');
    expect(contents(graph)).toEqual(contents(withLines(empty, 'd4 Nf6 c4', 'c4 Nf6 d4')));
    expect(name).toBe('A');
  });

  it('leaves the side open when the file does not say or disagrees', () => {
    expect(importPgn('1. e4 *').side).toBeUndefined();
    expect(
      importPgn('[Orientation "white"]\n1. e4 *\n[Orientation "black"]\n1. d4 *').side,
    ).toBeUndefined();
  });

  it('skips games from a custom position and reports them', () => {
    const custom = '[FEN "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"]\n1. e4 (1. e3) *';
    const result = importPgn(`${custom}\n\n[Event "Normal"]\n1. e4 *`);
    expect(result.skippedGames).toBe(1);
    expect(result.graph.moves.size).toBe(1);
    expect(() => importPgn(custom)).toThrow(PgnError);
  });

  it('cuts a line at a null move but keeps the rest', () => {
    const result = importPgn('1. e4 e5 (1... -- 2. d4 (2. Nf3) 2... d5) (1... c5) 2. Nf3 *');
    expect(contents(result.graph)).toEqual(contents(withLines(empty, 'e4 e5 Nf3', 'e4 c5')));
    expect(result.truncatedLines).toBe(1);
  });

  it.each([
    ['an illegal move', '1. e4\ne5 2. Ke3', /Line 2: "Ke3"/],
    ['an unclosed variation', '1. e4 (1. d4', /never closed/],
    ['a stray bracket', '1. e4 )', /unexpected/],
    ['an empty file', '  \n', /no games/],
    ['text that is not PGN', 'hello world', /not a legal move/],
  ])('rejects %s', (_, text, message) => {
    expect(() => importPgn(text)).toThrow(message);
  });

  it('gives a re-imported move the same ID', () => {
    const repertoire = withLines(empty, 'e4 e5');
    const { graph } = importPgn(exportPgn(repertoire));
    expect([...graph.moves.keys()]).toEqual([...repertoire.moves.keys()]);
    expect(graph.positions.has(keyAfter('e4 e5'))).toBe(true);
  });
});
