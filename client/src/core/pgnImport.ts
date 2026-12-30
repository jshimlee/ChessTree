import { Chess } from 'chess.js';
import { playMove, positionKey, START_KEY } from './position.ts';
import type { MoveGraph, MoveId, PositionKey, RepertoireMove, Side } from './types.ts';

export interface PgnImport {
  /** Undefined when the file does not say. */
  name: string | undefined;
  side: Side | undefined;
  /** All games in the file, merged. */
  graph: MoveGraph;
  /** Games that do not begin at the initial position. */
  skippedGames: number;
  /** Lines cut short at a null move, which some annotators use to show a threat. */
  truncatedLines: number;
}

export class PgnError extends Error {}

const TOKEN = new RegExp(
  [
    String.raw`(?<skip>\s+|\{[^}]*\}|;[^\n]*|(?<=^|\n)%[^\n]*|\$\d+|e\.p\.)`,
    String.raw`\[\s*(?<header>\w+)\s+"(?<value>(?:[^"\\]|\\.)*)"\s*\]`,
    String.raw`(?<result>(?:1-0|0-1|1\/2-1\/2)(?![\w-])|\*)`,
    String.raw`(?<number>\d+\s*(?:\.+|…)|\d+(?![\w-])|\.+|…)`,
    String.raw`(?<nullMove>--|Z0|@@@@)`,
    String.raw`(?<open>\()`,
    String.raw`(?<close>\))`,
    String.raw`(?<glyph>[!?=±∓∞⩲⩱□]+|\+[-=]|-\+)`,
    String.raw`(?<san>[A-Za-z0][\w=-]*[+#]*)`,
  ].join('|'),
  'y',
);

/** `null` means the position is unknown because a null move came before it. */
type Current = PositionKey | null;

export function importPgn(text: string): PgnImport {
  const positions = new Set([START_KEY]);
  const moves = new Map<MoveId, RepertoireMove>();
  const sides = new Set<Side>();
  let name: string | undefined;
  let skippedGames = 0;
  let truncatedLines = 0;
  let sawPgn = false;

  // State of the game being read.
  let inMoves = false;
  let skipping = false;
  let current: Current = START_KEY;
  let previous: Current | undefined;
  let outer: { current: Current; previous: Current | undefined }[] = [];

  const source = text.replace(/^\uFEFF/, '');
  function fail(message: string, index: number): never {
    const line = source.slice(0, index).split('\n').length;
    throw new PgnError(`Line ${line}: ${message}`);
  }

  function endGame(index: number) {
    if (outer.length > 0) fail('a variation is never closed.', index);
    inMoves = false;
    skipping = false;
    current = START_KEY;
    previous = undefined;
  }

  function readHeader(header: string, value: string, index: number) {
    if (header === 'Event' && name === undefined && !/^\??$/.test(value.trim())) {
      name = value.trim();
    } else if (header === 'Orientation') {
      const side = value.toLowerCase();
      if (side === 'white' || side === 'black') sides.add(side);
    } else if (header === 'FEN' && !startsNormally(value, index)) {
      skipping = true;
      skippedGames += 1;
    }
  }

  function startsNormally(fen: string, index: number): boolean {
    try {
      return positionKey(new Chess(fen)) === START_KEY;
    } catch {
      return fail(`"${fen}" is not a valid position.`, index);
    }
  }

  let index = 0;
  while (index < source.length) {
    TOKEN.lastIndex = index;
    const match = TOKEN.exec(source);
    if (!match) return fail(`could not read "${source.slice(index, index + 20).trim()}".`, index);
    const token = match.groups!;

    if (token.header !== undefined) {
      if (inMoves) endGame(index);
      sawPgn = true;
      readHeader(token.header, token.value!.replace(/\\(.)/g, '$1'), index);
    } else if (token.result) {
      if (outer.length === 0) endGame(index);
    } else if (!token.skip && !token.number && !token.glyph) {
      inMoves = true;
      sawPgn = true;
      if (!skipping) {
        if (token.open) {
          if (previous === undefined) fail('a variation comes before any move.', index);
          outer.push({ current, previous });
          current = previous!;
          previous = undefined;
        } else if (token.close) {
          const resumed = outer.pop() ?? fail('unexpected ")".', index);
          ({ current, previous } = resumed);
        } else if (token.nullMove) {
          if (current !== null) truncatedLines += 1;
          previous = current;
          current = null;
        } else if (current === null) {
          previous = null;
        } else {
          const san = token.san!.replace(/^0-0-0/, 'O-O-O').replace(/^0-0/, 'O-O');
          const move: RepertoireMove =
            playMove(current, san) ?? fail(`"${token.san}" is not a legal move here.`, index);
          positions.add(move.to);
          if (!moves.has(move.id)) moves.set(move.id, move);
          previous = current;
          current = move.to;
        }
      }
    }
    index = TOKEN.lastIndex;
  }
  endGame(index);

  if (!sawPgn) throw new PgnError('The file has no games in it.');
  if (skippedGames > 0 && moves.size === 0) {
    throw new PgnError('Every game in the file starts from a custom position.');
  }
  return {
    name,
    side: sides.size === 1 ? [...sides][0] : undefined,
    graph: { positions, moves },
    skippedGames,
    truncatedLines,
  };
}
