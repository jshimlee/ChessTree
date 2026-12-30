import { START_KEY } from './position.ts';
import { movesFrom } from './repertoire.ts';
import type { PositionKey, Repertoire } from './types.ts';

const MAX_LINE_LENGTH = 80;

/**
 * Writes each move exactly once. A line stops when it reaches a position whose
 * moves are written elsewhere, which keeps transpositions compact and loops
 * finite. Importing merges equal positions, so nothing is lost.
 */
export function exportPgn(repertoire: Repertoire): string {
  const headers = [
    ['Event', repertoire.name],
    ['Site', '?'],
    ['Date', '????.??.??'],
    ['Round', '-'],
    ['White', '?'],
    ['Black', '?'],
    ['Result', '*'],
    ['Orientation', repertoire.side],
  ].map(([name, value]) => `[${name} "${escapeHeader(value!)}"]`);

  return `${headers.join('\n')}\n\n${wrap([...moveTokens(repertoire), '*'])}\n`;
}

function moveTokens(repertoire: Repertoire): string[] {
  const written = new Set<PositionKey>();

  function movesAt(key: PositionKey, ply: number, needsNumber: boolean): string[] {
    if (written.has(key)) return [];
    written.add(key);

    const [first, ...others] = movesFrom(repertoire, key);
    if (!first) return [];
    // Written before the variations so shared positions continue in the outer line.
    const continuation = movesAt(first.to, ply + 1, others.length > 0);
    const variations = others.flatMap((move) => {
      const tokens = [...numbered(move.san, ply, true), ...movesAt(move.to, ply + 1, false)];
      tokens[0] = `(${tokens[0]}`;
      tokens[tokens.length - 1] += ')';
      return tokens;
    });
    return [...numbered(first.san, ply, needsNumber), ...variations, ...continuation];
  }

  return movesAt(START_KEY, 0, true);
}

function numbered(san: string, ply: number, needsNumber: boolean): string[] {
  const number = Math.floor(ply / 2) + 1;
  if (ply % 2 === 0) return [`${number}.`, san];
  return needsNumber ? [`${number}...`, san] : [san];
}

function escapeHeader(value: string): string {
  return value.replace(/\s+/g, ' ').replace(/[\\"]/g, '\\$&');
}

function wrap(tokens: string[]): string {
  const lines: string[] = [];
  let line = '';
  for (const token of tokens) {
    if (line && line.length + 1 + token.length > MAX_LINE_LENGTH) {
      lines.push(line);
      line = token;
    } else {
      line = line ? `${line} ${token}` : token;
    }
  }
  return [...lines, line].join('\n');
}
