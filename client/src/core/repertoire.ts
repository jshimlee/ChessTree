import { START_KEY } from './position.ts';
import type { MoveGraph, PositionKey, Repertoire, RepertoireMove, Side } from './types.ts';

const emptyGraph: MoveGraph = { positions: new Set([START_KEY]), moves: new Map() };

export function createRepertoire(name: string, side: Side, graph = emptyGraph): Repertoire {
  return { id: crypto.randomUUID(), name, side, positions: graph.positions, moves: graph.moves };
}

const outgoingCache = new WeakMap<MoveGraph, Map<PositionKey, RepertoireMove[]>>();

/** The repertoire's moves from a position, in the order they were added. */
export function movesFrom(graph: MoveGraph, key: PositionKey): readonly RepertoireMove[] {
  let outgoing = outgoingCache.get(graph);
  if (!outgoing) {
    outgoing = Map.groupBy(graph.moves.values(), (move) => move.from);
    outgoingCache.set(graph, outgoing);
  }
  return outgoing.get(key) ?? [];
}

/**
 * Adds a line that starts from any position in the repertoire. Returns the same
 * object when every move is already there.
 */
export function addLine(repertoire: Repertoire, line: readonly RepertoireMove[]): Repertoire {
  if (line.every((move) => repertoire.moves.has(move.id))) return repertoire;

  const positions = new Set(repertoire.positions);
  const moves = new Map(repertoire.moves);
  for (const move of line) {
    if (!positions.has(move.from)) throw new Error('The line is not connected to the repertoire.');
    positions.add(move.to);
    if (!moves.has(move.id)) moves.set(move.id, move);
  }
  return { ...repertoire, positions, moves };
}

/** The position itself plus everything only reachable from the start through it. */
export function positionsRemovedWith(graph: MoveGraph, key: PositionKey): Set<PositionKey> {
  if (key === START_KEY) throw new Error('The start position cannot be deleted.');
  if (!graph.positions.has(key)) return new Set();

  const reachable = new Set([START_KEY]);
  // A Set visits items added while it is being iterated, so this walks the graph.
  for (const position of reachable) {
    for (const move of movesFrom(graph, position)) {
      if (move.to !== key) reachable.add(move.to);
    }
  }
  return new Set([...graph.positions].filter((position) => !reachable.has(position)));
}

export function deletePosition(repertoire: Repertoire, key: PositionKey): Repertoire {
  const removed = positionsRemovedWith(repertoire, key);
  if (removed.size === 0) return repertoire;
  return {
    ...repertoire,
    positions: new Set([...repertoire.positions].filter((position) => !removed.has(position))),
    moves: new Map(
      [...repertoire.moves].filter(([, move]) => !removed.has(move.from) && !removed.has(move.to)),
    ),
  };
}
