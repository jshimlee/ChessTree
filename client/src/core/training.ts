import { START_KEY, turnOf } from './position.ts';
import { movesFrom } from './repertoire.ts';
import type { MoveGraph, PositionKey, Repertoire, RepertoireMove, Side } from './types.ts';

/** Returns a number from 0 up to but not including 1, like `Math.random`. */
export type Random = () => number;

const pick = <T>(items: readonly T[], random: Random) => items[Math.floor(random() * items.length)];

/**
 * A random line to drill, from the start to a random leaf. Undefined when the
 * repertoire has no move for the user to play.
 */
export function pickPath(repertoire: Repertoire, random: Random): RepertoireMove[] | undefined {
  const { side } = repertoire;
  // A line that ends after White's first move gives Black nothing to do.
  const tooShort = new Set([START_KEY]);
  if (side === 'black') {
    for (const move of movesFrom(repertoire, START_KEY)) tooShort.add(move.to);
  }
  const leaves = [...repertoire.positions].filter(
    (key) => movesFrom(repertoire, key).length === 0 && !tooShort.has(key),
  );
  const leaf = pick(leaves, random);
  const path = leaf ? randomPath(repertoire, leaf, random) : wander(repertoire, random);
  return path.some((move) => turnOf(move.from) === side) ? path : undefined;
}

/** Any route that repeats no position can be chosen, including through hidden links. */
function randomPath(graph: MoveGraph, target: PositionKey, random: Random): RepertoireMove[] {
  // Positions that turned out to be dead ends stay visited, so each is tried once.
  const visited = new Set([START_KEY]);
  const path: RepertoireMove[] = [];
  const untried = [shuffle(movesFrom(graph, START_KEY), random)];

  while (path.at(-1)?.to !== target) {
    const move = untried.at(-1)!.pop();
    if (!move) {
      untried.pop();
      path.pop();
    } else if (!visited.has(move.to)) {
      visited.add(move.to);
      path.push(move);
      untried.push(shuffle(movesFrom(graph, move.to), random));
    }
  }
  return path;
}

/** For a repertoire in which every line loops, so there is no leaf to aim for. */
function wander(graph: MoveGraph, random: Random): RepertoireMove[] {
  const visited = new Set([START_KEY]);
  const path: RepertoireMove[] = [];
  for (;;) {
    const from = path.at(-1)?.to ?? START_KEY;
    const move = pick(movesFrom(graph, from).filter(({ to }) => !visited.has(to)), random);
    if (!move) return path;
    visited.add(move.to);
    path.push(move);
  }
}

function shuffle<T>(items: readonly T[], random: Random): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [result[index], result[other]] = [result[other]!, result[index]!];
  }
  return result;
}

export type Feedback =
  /** Matched the path. */
  | { kind: 'correct'; move: RepertoireMove }
  /** In the repertoire, but not on this path. */
  | { kind: 'alternative'; move: RepertoireMove }
  | { kind: 'wrong'; move: RepertoireMove };

export interface Drill {
  readonly side: Side;
  readonly path: readonly RepertoireMove[];
  /** How many moves of the path have been played. */
  readonly played: number;
  /** About the user's latest attempt. */
  readonly feedback: Feedback | undefined;
  /** Whether the next path move is highlighted. */
  readonly revealed: boolean;
  /** Indices in the path of moves the user got wrong at least once. */
  readonly missed: ReadonlySet<number>;
}

export function startDrill(side: Side, path: readonly RepertoireMove[]): Drill {
  return { side, path, played: 0, feedback: undefined, revealed: false, missed: new Set() };
}

export type Turn = 'user' | 'opponent' | 'finished';

export function turnIn(drill: Drill): Turn {
  const next = drill.path[drill.played];
  if (!next) return 'finished';
  return turnOf(next.from) === drill.side ? 'user' : 'opponent';
}

/** Keeps feedback on screen, because it is about the user's move just before. */
export function playOpponentMove(drill: Drill): Drill {
  return turnIn(drill) === 'opponent' ? { ...drill, played: drill.played + 1 } : drill;
}

/** Checks a move by the user. Only the path's own move advances the drill. */
export function attempt(drill: Drill, graph: MoveGraph, move: RepertoireMove): Drill {
  if (turnIn(drill) !== 'user') return drill;
  if (move.id === drill.path[drill.played]!.id) {
    return {
      ...drill,
      played: drill.played + 1,
      feedback: { kind: 'correct', move },
      revealed: false,
    };
  }
  if (graph.moves.has(move.id)) {
    return { ...drill, feedback: { kind: 'alternative', move }, revealed: true };
  }
  return {
    ...drill,
    feedback: { kind: 'wrong', move },
    missed: new Set(drill.missed).add(drill.played),
  };
}

export function retry(drill: Drill): Drill {
  return { ...drill, feedback: undefined };
}

export function reveal(drill: Drill): Drill {
  return { ...drill, feedback: undefined, revealed: true };
}

export function resultOf({ side, path, missed }: Drill) {
  const total = path.filter((move) => turnOf(move.from) === side).length;
  return {
    total,
    correct: total - missed.size,
    missed: [...missed].sort((a, b) => a - b).map((index) => ({ ply: index, move: path[index]! })),
  };
}
