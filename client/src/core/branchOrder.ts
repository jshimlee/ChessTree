/**
 * Chooses which edges of a layered graph to draw and in what order branches go
 * around the center, hiding as few edges as possible.
 *
 * Works on node indices only. Node 0 is the center, and nodes are sorted by ring.
 */

const TURN = 2 * Math.PI;

/** An edge from a node to one on the next ring out. */
export interface LayerEdge {
  from: number;
  to: number;
}

export interface DrawnEdge {
  /** Index into the edges passed in. */
  edge: number;
  /** Whole turns to add to the target's angle, so an edge can go around either way. */
  turns: number;
}

export interface Placement {
  /** For each node. */
  angles: number[];
  /** For each ring. */
  ringRadii: number[];
}

/** Positions nodes for given children, which must be laid out in the order listed. */
export type Placer = (children: readonly number[][]) => Placement;

export interface BranchOrder {
  /** For each node, the index of the edge on its main path. -1 for the center. */
  parentEdge: number[];
  drawn: DrawnEdge[];
  placement: Placement;
}

/** A spanning tree. Its own edges never cross, whatever the order. */
interface Tree {
  /** For each node, the index of the edge that leads to it. */
  parentEdge: number[];
  children: number[][];
}

interface Candidate {
  tree: Tree;
  placement: Placement;
  drawn: DrawnEdge[];
  /** Edges that would cross another or be too long. */
  hidden: number[];
}

/** Edges on a main path are always drawn. Others are hidden if longer than `maxArc`. */
export function orderBranches(
  rings: readonly number[],
  edges: readonly LayerEdge[],
  place: Placer,
  maxArc: number,
): BranchOrder {
  const evaluate = createEvaluator(rings, edges, place, maxArc);

  const initial: Tree = { parentEdge: rings.map(() => -1), children: rings.map(() => []) };
  edges.forEach(({ from, to }, index) => {
    if (initial.parentEdge[to] !== -1) return;
    initial.parentEdge[to] = index;
    initial.children[from]!.push(to);
  });

  // Counted in evaluations, not time, so the same repertoire always looks the same.
  let budget = Math.min(4000, Math.ceil(400_000 / (rings.length + edges.length)));

  function improve(start: Candidate): Candidate {
    let best = start;
    for (let improved = true; improved; ) {
      improved = false;
      for (const edge of best.hidden) {
        for (const tree of rearrangements(best.tree, edges, edge)) {
          if (budget-- <= 0) return best;
          const candidate = evaluate(tree);
          if (candidate.hidden.length < best.hidden.length) {
            best = candidate;
            improved = true;
            break;
          }
        }
        if (improved) break;
      }
    }
    return best;
  }

  let best = improve(evaluate(initial));
  // Escape local optima by applying a few rearrangements regardless of their cost.
  const random = createRandom();
  while (best.hidden.length > 0 && budget > 0) {
    let candidate = best;
    for (let kicks = 1 + random(3); kicks > 0 && candidate.hidden.length > 0; kicks--) {
      const options = rearrangements(
        candidate.tree,
        edges,
        candidate.hidden[random(candidate.hidden.length)]!,
      );
      candidate = evaluate(options[random(options.length)]!);
      budget--;
    }
    candidate = improve(candidate);
    if (candidate.hidden.length < best.hidden.length) best = candidate;
  }
  return { parentEdge: best.tree.parentEdge, drawn: best.drawn, placement: best.placement };
}

function createEvaluator(
  rings: readonly number[],
  edges: readonly LayerEdge[],
  place: Placer,
  maxArc: number,
) {
  const edgesByRing: number[][] = [];
  edges.forEach(({ from }, index) => (edgesByRing[rings[from]!] ??= []).push(index));

  return (tree: Tree): Candidate => {
    const placement = place(tree.children);
    const { angles, ringRadii } = placement;
    const drawn: DrawnEdge[] = [];
    const hidden: number[] = [];

    edgesByRing.forEach((ringEdges, ring) => {
      const maxSweep = Math.min(TURN, maxArc / ((ringRadii[ring]! + ringRadii[ring + 1]!) / 2));
      const spans: Span[] = [];
      const optional: { edge: number; span: Span; turns: number }[] = [];
      for (const edge of ringEdges) {
        const { from, to } = edges[edge]!;
        const start = angles[from]!;
        const end = angles[to]!;
        if (tree.parentEdge[to] === edge) {
          spans.push([start, end]);
          drawn.push({ edge, turns: 0 });
        } else {
          for (const turns of [-1, 0, 1]) {
            const span: Span = [start, end + turns * TURN];
            if (sweep(span) < maxSweep) optional.push({ edge, span, turns });
          }
        }
      }

      optional.sort((a, b) => sweep(a.span) - sweep(b.span));
      const added = new Set<number>();
      for (const { edge, span, turns } of optional) {
        if (added.has(edge) || spans.some((other) => spansCross(span, other))) continue;
        added.add(edge);
        spans.push(span);
        drawn.push({ edge, turns });
      }
      for (const edge of ringEdges) {
        if (tree.parentEdge[edges[edge]!.to] !== edge && !added.has(edge)) hidden.push(edge);
      }
    });
    return { tree, placement, drawn, hidden };
  };
}

/** Start and end angle of an edge. The end may lie outside one turn. */
export type Span = readonly [start: number, end: number];

const sweep = ([start, end]: Span) => Math.abs(end - start);

/**
 * Whether two edges between the same pair of rings cross. Every edge turns at
 * the same rate on its way out, so they cross exactly when their order flips.
 */
export function spansCross(a: Span, b: Span): boolean {
  for (let turns = -2; turns <= 2; turns++) {
    const start = a[0] - b[0] - turns * TURN;
    const end = a[1] - b[1] - turns * TURN;
    // Edges that share an endpoint touch there without crossing.
    if (Math.abs(start) > 1e-9 && Math.abs(end) > 1e-9 && start > 0 !== end > 0) return true;
  }
  return false;
}

/** Trees in which the hidden edge's two possible parents sit next to each other. */
function rearrangements(tree: Tree, edges: readonly LayerEdge[], hidden: number): Tree[] {
  const { to } = edges[hidden]!;
  const shown = tree.parentEdge[to]!;
  const results: Tree[] = [];
  for (const parentEdge of [shown, hidden]) {
    const near = edges[parentEdge]!.from;
    const far = edges[parentEdge === shown ? hidden : shown]!.from;
    for (const side of ['first', 'last'] as const) {
      for (const mover of ['near', 'far'] as const) {
        const next: Tree = {
          parentEdge: tree.parentEdge.with(to, parentEdge),
          children: tree.children.map((list) => [...list]),
        };
        remove(next.children[edges[shown]!.from]!, to);
        next.children[near]!.push(to);
        bringTogether(next, edges, near, far, to, side, mover);
        results.push(next);
      }
    }
  }
  return results;
}

/**
 * Places `far` right beside `near`, with `child` on the edge of `near` that
 * faces it. `side` says which edge that is.
 */
function bringTogether(
  tree: Tree,
  edges: readonly LayerEdge[],
  near: number,
  far: number,
  child: number,
  side: 'first' | 'last',
  mover: 'near' | 'far',
) {
  const parentOf = (node: number) => edges[tree.parentEdge[node]!]!.from;
  const farSide = side === 'first' ? 'last' : 'first';

  moveToEnd(tree.children[near]!, child, side);
  while (parentOf(near) !== parentOf(far)) {
    moveToEnd(tree.children[parentOf(near)]!, near, side);
    moveToEnd(tree.children[parentOf(far)]!, far, farSide);
    near = parentOf(near);
    far = parentOf(far);
  }

  const siblings = tree.children[parentOf(near)]!;
  const [moved, anchor] = mover === 'near' ? [near, far] : [far, near];
  const before = (moved === far) === (side === 'first');
  remove(siblings, moved);
  siblings.splice(siblings.indexOf(anchor) + (before ? 0 : 1), 0, moved);
}

function remove(list: number[], item: number) {
  list.splice(list.indexOf(item), 1);
}

function moveToEnd(list: number[], item: number, end: 'first' | 'last') {
  remove(list, item);
  if (end === 'first') list.unshift(item);
  else list.push(item);
}

/** Seeded, so layouts are repeatable. */
function createRandom() {
  let seed = 1;
  return (limit: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % limit;
  };
}
