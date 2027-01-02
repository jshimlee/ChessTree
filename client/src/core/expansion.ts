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

/** One way on from a position, and how often it is taken there. */
interface Way {
  move: RepertoireMove;
  share: number;
}

/**
 * The opponent's move out of the repertoire that is most likely to come up in a
 * game, whether it continues a line or branches off in the middle of one.
 * Undefined when no game leaves the repertoire that way.
 *
 * The opponent is taken to play like the games that Lichess has from each position.
 * The user's moves count as certain, also where the repertoire has several, so their
 * popularity does not matter. See `findChances` for positions with several routes.
 *
 * Lichess limits requests, so only positions with the opponent to move are looked
 * up, most likely first, until none left can beat the best move found. What they
 * say is added to `known`. Passing that again makes the next search ask only about
 * positions it has not seen, whatever was added or deleted.
 */
export async function findExpansion(
  repertoire: Repertoire,
  explore: (position: PositionKey) => Promise<readonly ExplorerMove[]>,
  known: Map<PositionKey, readonly PlayedMove[]> = new Map(),
  onProgress: (lookedUp: number) => void = () => {},
): Promise<RepertoireMove | undefined> {
  let lookedUp = 0;
  for (;;) {
    const { best, lookUp } = survey(repertoire, known);
    if (!lookUp) return best;
    if (isGameOver(lookUp)) known.set(lookUp, []);
    else {
      known.set(lookUp, readMoves(lookUp, await explore(lookUp)));
      onProgress(++lookedUp);
    }
  }
}

/**
 * The best move as far as `known` tells, and the position to look up next.
 * `lookUp` is undefined once no other move can be more likely than the best.
 *
 * One exception: a position not looked up may have a reply that transposes into
 * another line, which is only noticed when it is looked up.
 */
function survey(repertoire: Repertoire, known: ReadonlyMap<PositionKey, readonly PlayedMove[]>) {
  const isUnknown = (key: PositionKey) => turnOf(key) !== repertoire.side && !known.has(key);
  const { order, waysFrom } = sortPositions(repertoire, known);
  const chances = findChances(repertoire, order, waysFrom, isUnknown);
  const isNew = ({ move }: Way) => !repertoire.positions.has(move.to);

  /** Positions whose replies must be looked up to follow the routes further. */
  const frontier: PositionKey[] = [];
  let best: { move: RepertoireMove; chance: number } | undefined;
  for (const key of order) {
    const { atLeast } = chances.get(key)!;
    if (atLeast === 0) continue;
    if (isUnknown(key)) {
      frontier.push(key);
      continue;
    }
    for (const way of waysFrom.get(key)!) {
      const chance = atLeast * way.share;
      if (isNew(way) && chance > (best?.chance ?? 0)) best = { move: way.move, chance };
    }
  }

  const canBeatBest = (key: PositionKey) => {
    if (turnOf(key) === repertoire.side) return false;
    const { atMost } = chances.get(key)!;
    const limit = best?.chance ?? 0;
    if (isUnknown(key)) return atMost > limit;
    return waysFrom
      .get(key)!
      .some((way) => isNew(way) && way.move.id !== best?.move.id && atMost * way.share > limit);
  };
  const contested = new Set(order.filter(canBeatBest));
  const lookUp = frontier
    .sort((a, b) => chances.get(b)!.atLeast - chances.get(a)!.atLeast)
    .find((key) => leadsTo(key, contested, waysFrom));
  return { best: best?.move, lookUp };
}

/** Limits on a probability, which are equal once all routes are looked up. */
interface Chance {
  atLeast: number;
  atMost: number;
}

/**
 * How likely each position is when the user picks the moves that lead there.
 * Where routes split, the opponent's replies add up. The user's own moves do not,
 * because only one of them can be played in a game, so the best one counts.
 */
function findChances(
  repertoire: Repertoire,
  order: readonly PositionKey[],
  waysFrom: ReadonlyMap<PositionKey, readonly Way[]>,
  isUnknown: (key: PositionKey) => boolean,
) {
  const through = (key: PositionKey, share: number, { atLeast, atMost }: Chance): Chance =>
    // A reply not looked up can have any share.
    isUnknown(key) ? { atLeast: 0, atMost } : { atLeast: atLeast * share, atMost: atMost * share };

  const waysInto = new Map<PositionKey, { from: PositionKey; share: number }[]>();
  for (const key of order) waysInto.set(key, []);
  for (const from of order) {
    for (const { move, share } of waysFrom.get(from)!) waysInto.get(move.to)?.push({ from, share });
  }

  /** Works back from a position with several ways in, over all positions before it. */
  const fromStart = (index: number): Chance => {
    const onward = new Map<PositionKey, Chance>([[order[index]!, { atLeast: 1, atMost: 1 }]]);
    for (let i = index - 1; i >= 0; i--) {
      const key = order[i]!;
      const isReply = turnOf(key) !== repertoire.side;
      let total: Chance | undefined;
      for (const { move, share } of waysFrom.get(key)!) {
        const next = onward.get(move.to);
        if (!next) continue;
        const { atLeast, atMost } = through(key, share, next);
        total ??= { atLeast: 0, atMost: 0 };
        total =
          isReply && !isUnknown(key)
            ? { atLeast: total.atLeast + atLeast, atMost: total.atMost + atMost }
            : { atLeast: Math.max(total.atLeast, atLeast), atMost: Math.max(total.atMost, atMost) };
      }
      if (total) onward.set(key, total);
    }
    return onward.get(START_KEY)!;
  };

  const chances = new Map<PositionKey, Chance>([[START_KEY, { atLeast: 1, atMost: 1 }]]);
  order.forEach((key, index) => {
    if (key === START_KEY) return;
    const [way, another] = waysInto.get(key)!;
    chances.set(
      key,
      another ? fromStart(index) : through(way!.from, way!.share, chances.get(way!.from)!),
    );
  });
  return chances;
}

/**
 * Orders the positions so that each comes after all that lead to it. That needs a
 * graph without loops, so moves that close one are left out of `waysFrom`:
 * repeating a position does not make it more likely to come up.
 */
function sortPositions(
  repertoire: Repertoire,
  known: ReadonlyMap<PositionKey, readonly PlayedMove[]>,
) {
  const waysFrom = new Map<PositionKey, Way[]>();
  const finished: PositionKey[] = [];
  const onRoute = new Set<PositionKey>();

  const visit = (key: PositionKey) => {
    onRoute.add(key);
    const ways = findWays(repertoire, known, key).filter(({ move }) => !onRoute.has(move.to));
    waysFrom.set(key, ways);
    for (const { move } of ways) {
      if (repertoire.positions.has(move.to) && !waysFrom.has(move.to)) visit(move.to);
    }
    onRoute.delete(key);
    finished.push(key);
  };
  visit(START_KEY);
  return { order: finished.reverse(), waysFrom };
}

/** The user's moves are certain. Replies not looked up also get 1, the most it can be. */
function findWays(
  repertoire: Repertoire,
  known: ReadonlyMap<PositionKey, readonly PlayedMove[]>,
  key: PositionKey,
): Way[] {
  const covered = movesFrom(repertoire, key);
  const played = turnOf(key) === repertoire.side ? undefined : known.get(key);
  if (!played) return covered.map((move) => ({ move, share: 1 }));

  const total = played.reduce((sum, { games }) => sum + games, 0);
  if (total === 0) return [];
  const ways = played.map(({ move, games }) => ({ move, share: games / total }));
  // A move missing from a full list may have as many games as the last one listed.
  if (played.length >= MAX_LISTED_MOVES) {
    const listed = new Set(played.map(({ move }) => move.id));
    const share = Math.min(...played.map(({ games }) => games)) / total;
    for (const move of covered) if (!listed.has(move.id)) ways.push({ move, share });
  }
  return ways;
}

/** Whether the position is one of the targets or comes before one. */
function leadsTo(
  key: PositionKey,
  targets: ReadonlySet<PositionKey>,
  waysFrom: ReadonlyMap<PositionKey, readonly Way[]>,
) {
  const found = new Set([key]);
  // A set also visits what is added to it on the way.
  for (const position of found) {
    if (targets.has(position)) return true;
    for (const { move } of waysFrom.get(position)!) {
      if (waysFrom.has(move.to)) found.add(move.to);
    }
  }
  return false;
}

function readMoves(from: PositionKey, listed: readonly ExplorerMove[]): PlayedMove[] {
  return listed.flatMap(({ san, white, draws, black }) => {
    const move = playMove(from, san);
    return move ? [{ move, games: white + draws + black }] : [];
  });
}
