export type Side = 'white' | 'black';

/** Normalized FEN without move counters. See `positionKey`. */
export type PositionKey = string;

/** Stable move identity. See `moveId`. */
export type MoveId = string;

export interface RepertoireMove {
  id: MoveId;
  from: PositionKey;
  to: PositionKey;
  /** For example `e2e4` or `e7e8q`. */
  uci: string;
  san: string;
}

/**
 * A directed graph of positions. Transpositions share a node and loops are
 * allowed, so never assume this is a tree.
 */
export interface MoveGraph {
  /** Always contains `START_KEY`, and everything in it is reachable from there. */
  readonly positions: ReadonlySet<PositionKey>;
  readonly moves: ReadonlyMap<MoveId, RepertoireMove>;
}

/** Immutable: every edit returns a new object, so identity tells whether it changed. */
export interface Repertoire extends MoveGraph {
  readonly id: string;
  readonly name: string;
  readonly side: Side;
}
