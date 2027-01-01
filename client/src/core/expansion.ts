import { Chess } from 'chess.js';
import type { ExplorerMove } from '../../../shared/api.ts';
import { keyToFen, playMove, START_KEY, turnOf } from './position.ts';
import { movesFrom } from './repertoire.ts';
import type { PositionKey, Repertoire, RepertoireMove } from './types.ts';

/** Lichess lists only this many moves, most played first. */
const MAX_LISTED_MOVES = 12;

/** Whether the opponent has a move anywhere in the repertoire. */
export function canExpand(repertoire: Repertoire): boolean {
  return [...repertoire.positions].some(
    (key) => turnOf(key) !== repertoire.side && !isGameOver(key),
  );
}

/** Positions after an opponent's move that the repertoire has no answer to. */
export function unansweredPositions(repertoire: Repertoire): PositionKey[] {
  return [...repertoire.positions].filter(
    (key) =>
      key !== START_KEY &&
      turnOf(key) === repertoire.side &&
      movesFrom(repertoire, key).length === 0 &&
      !isGameOver(key),
  );
}

const isGameOver = (key: PositionKey) => new Chess(keyToFen(key)).isGameOver();

/** A move that Lichess lists, and how many games played it. */
export interface PlayedMove {
  move: RepertoireMove;
  games: number;
}

/**
 * The opponent's most common move from the repertoire to a position outside it,
 * whether it continues a line or branches off in the middle of one. Undefined
 * when no game leaves the repertoire that way.
 *
 * "Common" means games that get there through the repertoire, by the most played
 * route. A position's own count also has games that arrived by other move orders,
 * so it is capped at the count of the position before it. That number never grows
 * along a line, which is what makes stopping early safe: positions are looked up
 * most common first, until none left can beat the best.
 *
 * Lichess limits requests, so only positions with the opponent to move are looked
 * up. What they say is added to `known`. Passing that again makes the next search
 * ask only about positions it has not seen, whatever was added or deleted.
 */
export async function findExpansion(
  repertoire: Repertoire,
  explore: (position: PositionKey) => Promise<readonly ExplorerMove[]>,
  known: Map<PositionKey, readonly PlayedMove[]> = new Map(),
  onProgress: (lookedUp: number) => void = () => {},
): Promise<RepertoireMove | undefined> {
  let best: PlayedMove | undefined;
  /** At most how many games reach each position found so far but not visited. */
  const pending = new Map([[START_KEY, Infinity]]);
  const visited = new Set<PositionKey>();
  let lookedUp = 0;

  const reach = (position: PositionKey, games: number) => {
    if (visited.has(position)) return;
    pending.set(position, Math.max(games, pending.get(position) ?? 0));
  };

  for (;;) {
    const next = mostCommon(pending);
    if (!next || next.games <= (best?.games ?? 0)) return best?.move;
    const { key } = next;
    pending.delete(key);
    visited.add(key);

    const nextMoves = movesFrom(repertoire, key);
    if (turnOf(key) === repertoire.side) {
      // The position after the move will tell how many games got there.
      for (const move of nextMoves) reach(move.to, next.games);
      continue;
    }

    let played = known.get(key);
    if (!played) {
      if (isGameOver(key)) played = [];
      else {
        played = readMoves(key, await explore(key));
        onProgress(++lookedUp);
      }
      known.set(key, played);
    }
    const total = played.reduce((sum, { games }) => sum + games, 0);
    if (total === 0) continue;
    const share = Math.min(1, next.games / total);

    for (const { move, games } of played) {
      const arriving = games * share;
      // A reply can also transpose to a position that the repertoire reaches another way.
      if (repertoire.positions.has(move.to)) reach(move.to, arriving);
      else if (arriving > (best?.games ?? 0)) best = { move, games: arriving };
    }
    // A move missing from a full list may have as many games as the last one listed.
    if (played.length >= MAX_LISTED_MOVES) {
      const listed = new Set(played.map(({ move }) => move.id));
      const fewest = Math.min(...played.map(({ games }) => games)) * share;
      for (const move of nextMoves) if (!listed.has(move.id)) reach(move.to, fewest);
    }
  }
}

function readMoves(from: PositionKey, listed: readonly ExplorerMove[]): PlayedMove[] {
  return listed.flatMap(({ san, white, draws, black }) => {
    const move = playMove(from, san);
    return move ? [{ move, games: white + draws + black }] : [];
  });
}

function mostCommon(pending: ReadonlyMap<PositionKey, number>) {
  let result: { key: PositionKey; games: number } | undefined;
  for (const [key, games] of pending) {
    if (!result || games > result.games) result = { key, games };
  }
  return result;
}
