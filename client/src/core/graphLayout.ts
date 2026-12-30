import { type LayerEdge, orderBranches, type Placement } from './branchOrder.ts';
import { START_KEY } from './position.ts';
import { movesFrom } from './repertoire.ts';
import type { MoveGraph, MoveId, PositionKey, RepertoireMove, Side } from './types.ts';

export const FONT_SIZE = 14;
export const EDGE_FONT_SIZE = 13;
export const BADGE_RADIUS = 8;

/** Generous for a semibold sans-serif, so labels fit without measuring text. */
const CHARACTER_WIDTH = 0.68;
const NODE_RADIUS = 28;
const NODE_PADDING = 3;
const BADGE_SPACING = 2 * BADGE_RADIUS + 3;
/** From a node's outline to the center of its badges. */
const BADGE_OFFSET = 4;
const NODE_MARGIN = 5;
/** Leaves room for an edge label between two rings. */
const RING_SPACE = 48;
/** How far apart siblings are when there is room, in ring gaps. */
const SIBLING_SPREAD = 2;
/** A side path that sweeps further than this becomes a pair of badges. */
const MAX_ARC = 600;
/** Points on an edge for each eighth of a turn it sweeps. */
const EDGE_STEPS = 24;
/** Being further than this from its surroundings does not make a label clearer. */
const LABEL_CLEARANCE = 8;

export interface Point {
  x: number;
  y: number;
}

export interface GraphNode extends Point {
  key: PositionKey;
  /** Half-moves from the start by the shortest route. */
  ring: number;
  /** The move on the main path to this node, or `Start`. */
  label: string;
  fontSize: number;
  /** Who played the move that reaches this node. Undefined for the start. */
  movedBy: Side | undefined;
  /** The last move of the main path here, which is always drawn. Undefined for the start. */
  parentMove: RepertoireMove | undefined;
  badges: GraphBadge[];
}

export interface GraphEdge {
  move: RepertoireMove;
  points: Point[];
  /** Where to write the move. Set only on side paths, whose move is not on the node. */
  label: Point | undefined;
}

/** One end of a move that is not drawn as an edge. */
export interface GraphBadge extends Point {
  /** The same on both ends, and unique in the graph. */
  number: number;
  move: RepertoireMove;
  partner: PositionKey;
}

export interface GraphLayout {
  nodes: ReadonlyMap<PositionKey, GraphNode>;
  edges: GraphEdge[];
  /** Every node has this radius. */
  nodeRadius: number;
  /** The distance of each ring from the center. */
  ringRadii: number[];
  bounds: { left: number; top: number; right: number; bottom: number };
}

export function layoutGraph(graph: MoveGraph): GraphLayout {
  const ringOf = findRings(graph);
  const keys = [...ringOf.keys()];
  const rings = [...ringOf.values()];
  const indexOf = new Map(keys.map((key, index) => [key, index]));

  // Visiting nodes in ring order keeps edges, and so branches, in a stable order.
  const outward: (LayerEdge & { move: RepertoireMove })[] = [];
  for (const key of keys) {
    for (const move of movesFrom(graph, key)) {
      if (ringOf.get(move.to) === ringOf.get(key)! + 1) {
        outward.push({ from: indexOf.get(key)!, to: indexOf.get(move.to)!, move });
      }
    }
  }

  const nodeRadius = findNodeRadius(graph, outward);
  const extent = nodeRadius + BADGE_OFFSET + BADGE_RADIUS;
  const { parentEdge, drawn, placement } = orderBranches(
    rings,
    outward,
    createPlacer(rings, extent),
    MAX_ARC,
  );
  const { angles, ringRadii } = placement;

  const nodes = new Map<PositionKey, GraphNode>();
  keys.forEach((key, index) => {
    const ring = rings[index]!;
    const parentMove = outward[parentEdge[index]!]?.move;
    const label = parentMove?.san ?? 'Start';
    nodes.set(key, {
      key,
      ring,
      ...polar(angles[index]!, ringRadii[ring]!),
      label,
      fontSize: fittingFontSize(label, nodeRadius),
      movedBy: ring === 0 ? undefined : key.split(' ')[1] === 'b' ? 'white' : 'black',
      parentMove,
      badges: [],
    });
  });

  const drawnMoves = new Set(drawn.map(({ edge }) => outward[edge]!.move.id));
  const links = [...graph.moves.values()].filter((move) => !drawnMoves.has(move.id));
  addBadges(nodes, links, nodeRadius, (key) => angles[indexOf.get(key)!]!);

  const edges = drawn.map(({ edge, turns }): GraphEdge => {
    const { from, to, move } = outward[edge]!;
    const ring = rings[from]!;
    return {
      move,
      points: edgePoints(
        // The center has no angle of its own, so its edges are straight.
        from === 0 ? angles[to]! : angles[from]!,
        angles[to]! + turns * 2 * Math.PI,
        ringRadii[ring]! + extent,
        ringRadii[ring + 1]! - extent,
        extent,
      ),
      label: undefined,
    };
  });
  labelSidePaths(edges, nodes, nodeRadius);

  return { nodes, edges, nodeRadius, ringRadii, bounds: findBounds(nodes.values(), edges, extent) };
}

/** Edges count too, because one that goes around the center can reach past every node. */
function findBounds(nodes: Iterable<GraphNode>, edges: GraphEdge[], margin: number) {
  const bounds = { left: 0, top: 0, right: 0, bottom: 0 };
  for (const { x, y } of [...nodes, ...edges.flatMap((edge) => edge.points)]) {
    bounds.left = Math.min(bounds.left, x - margin);
    bounds.top = Math.min(bounds.top, y - margin);
    bounds.right = Math.max(bounds.right, x + margin);
    bounds.bottom = Math.max(bounds.bottom, y + margin);
  }
  return bounds;
}

/** The moves from the start to a node along its main path, a shortest route. */
export function pathTo(layout: GraphLayout, key: PositionKey): RepertoireMove[] {
  const path: RepertoireMove[] = [];
  for (let move = layout.nodes.get(key)?.parentMove; move; ) {
    path.push(move);
    move = layout.nodes.get(move.from)!.parentMove;
  }
  return path.reverse();
}

function findRings(graph: MoveGraph): Map<PositionKey, number> {
  const rings = new Map([[START_KEY, 0]]);
  // A Map visits entries added while it is being iterated, so this is a
  // breadth-first walk and the result is sorted by ring.
  for (const [key, ring] of rings) {
    for (const { to } of movesFrom(graph, key)) {
      if (!rings.has(to)) rings.set(to, ring + 1);
    }
  }
  return rings;
}

function fittingFontSize(label: string, nodeRadius: number): number {
  const width = 2 * (nodeRadius - NODE_PADDING);
  return Math.min(FONT_SIZE, width / (label.length * CHARACTER_WIDTH));
}

/** One size for the whole graph, larger only if a node might need many badges. */
function findNodeRadius(graph: MoveGraph, outward: readonly { move: RepertoireMove }[]): number {
  const waysIn = Map.groupBy(outward, ({ move }) => move.to);
  // A node's only way in from the previous ring is always drawn.
  const alwaysDrawn = new Set<MoveId>(
    [...waysIn.values()].filter((ways) => ways.length === 1).map((ways) => ways[0]!.move.id),
  );
  const possibleBadges = new Map<PositionKey, number>();
  let most = 0;
  for (const move of graph.moves.values()) {
    if (alwaysDrawn.has(move.id)) continue;
    for (const key of [move.from, move.to]) {
      const count = (possibleBadges.get(key) ?? 0) + 1;
      possibleBadges.set(key, count);
      most = Math.max(most, count);
    }
  }
  return Math.max(NODE_RADIUS, (most * BADGE_SPACING) / (2 * Math.PI) - BADGE_OFFSET + 1);
}

/**
 * Gives each node a wedge wide enough for itself and its whole subtree. Wedges on
 * a ring never overlap, so neither do nodes.
 */
function createPlacer(rings: readonly number[], extent: number) {
  const ringCount = rings.at(-1)! + 1;
  const ringGap = 2 * extent + RING_SPACE;

  return (children: readonly number[][]): Placement => {
    /** Children always come after their parent, so walk backwards. */
    function measure(scale: number) {
      const ownWedges = Array.from({ length: ringCount }, (_, ring) =>
        ring === 0 ? 0 : 2 * Math.asin((extent + NODE_MARGIN) / (ring * ringGap * scale)),
      );
      const wedges = new Array<number>(rings.length);
      const childWedges = new Array<number>(rings.length);
      for (let node = rings.length - 1; node >= 0; node--) {
        let sum = 0;
        for (const child of children[node]!) sum += wedges[child]!;
        childWedges[node] = sum;
        wedges[node] = Math.max(ownWedges[rings[node]!]!, sum);
      }
      return { wedges, childWedges };
    }

    // Grow the rings until everything fits in one turn.
    const fits = (scale: number) => measure(scale).wedges[0]! <= 2 * Math.PI;
    let scale = 1;
    while (!fits(scale)) scale *= 2;
    for (let low = scale / 2; scale > 1 && scale - low > 0.01 * scale; ) {
      const middle = (low + scale) / 2;
      if (fits(middle)) scale = middle;
      else low = middle;
    }

    const { wedges, childWedges } = measure(scale);
    const angles = [0];
    const available = [2 * Math.PI];
    for (let node = 0; node < rings.length; node++) {
      if (children[node]!.length === 0) continue;
      const ring = rings[node]!;
      const comfortable =
        ring === 0
          ? 2 * Math.PI
          : Math.min(
              // Beyond this, children would sit behind their parent.
              2 * Math.acos(ring / (ring + 1)),
              (children[node]!.length * SIBLING_SPREAD) / (ring + 1),
            );
      const total = Math.min(available[node]!, Math.max(childWedges[node]!, comfortable));
      let start = angles[node]! - total / 2;
      for (const child of children[node]!) {
        const wedge = (total * wedges[child]!) / childWedges[node]!;
        available[child] = wedge;
        angles[child] = start + wedge / 2;
        start += wedge;
      }
    }
    const ringRadii = Array.from({ length: ringCount }, (_, ring) => ring * ringGap * scale);
    return { angles, ringRadii };
  };
}

/**
 * Leaves and arrives pointing at the center, and turns only in the empty band
 * between the two rings of nodes, so an edge never touches an unrelated node.
 */
function edgePoints(
  startAngle: number,
  endAngle: number,
  bandStart: number,
  bandEnd: number,
  extent: number,
): Point[] {
  const sweep = Math.abs(endAngle - startAngle);
  const steps = EDGE_STEPS * Math.max(1, Math.ceil(sweep / (Math.PI / 4)));
  const points = [polar(startAngle, bandStart - extent)];
  for (let step = 0; step <= steps; step++) {
    const progress = step / steps;
    const eased = progress * progress * (3 - 2 * progress);
    points.push(
      polar(startAngle + (endAngle - startAngle) * eased, bandStart + (bandEnd - bandStart) * progress),
    );
  }
  points.push(polar(endAngle, bandEnd + extent));
  return points;
}

/** The space an edge label takes up around its center. */
export function edgeLabelSize(san: string) {
  return { width: san.length * CHARACTER_WIDTH * EDGE_FONT_SIZE, height: EDGE_FONT_SIZE };
}

/** Puts each label on its own edge, as clear as possible of everything around it. */
function labelSidePaths(
  edges: GraphEdge[],
  nodes: ReadonlyMap<PositionKey, GraphNode>,
  nodeRadius: number,
) {
  const ringOf = (key: PositionKey) => nodes.get(key)!.ring;
  const nodesByRing = Map.groupBy(nodes.values(), (node) => node.ring);
  const edgesByRing = Map.groupBy(edges, (edge) => ringOf(edge.move.from));

  for (const [ring, ringEdges] of edgesByRing) {
    const neighbors = [...nodesByRing.get(ring)!, ...nodesByRing.get(ring + 1)!];
    const circles = neighbors.flatMap((node) => [
      { x: node.x, y: node.y, radius: nodeRadius },
      ...node.badges.map(({ x, y }) => ({ x, y, radius: BADGE_RADIUS })),
    ]);
    const labels: (Point & { width: number; height: number })[] = [];

    for (const edge of ringEdges) {
      if (nodes.get(edge.move.to)!.parentMove === edge.move) continue;
      const size = edgeLabelSize(edge.move.san);
      const others = ringEdges.filter((other) => other !== edge).flatMap(({ points }) => points);

      const clearance = (at: Point) => {
        const gap = (other: Point, width: number, height: number) =>
          Math.hypot(
            Math.max(0, Math.abs(at.x - other.x) - width / 2),
            Math.max(0, Math.abs(at.y - other.y) - height / 2),
          );
        const solid = Math.min(
          LABEL_CLEARANCE,
          ...circles.map((circle) => gap(circle, size.width, size.height) - circle.radius),
          ...labels.map((label) => gap(label, size.width + label.width, size.height + label.height)),
        );
        const lines = others.reduce(
          (least, point) => Math.min(least, gap(point, size.width, size.height)),
          LABEL_CLEARANCE,
        );
        // Covering a node or a label is worse than covering part of a line.
        return 3 * solid + lines;
      };

      const middle = (edge.points.length - 1) / 2;
      const [best] = edge.points
        .slice(1, -1)
        .map((point, index) => ({
          point,
          clearance: clearance(point),
          offCenter: Math.abs(index + 1 - middle),
        }))
        .sort((a, b) => b.clearance - a.clearance || a.offCenter - b.offCenter);
      edge.label = best!.point;
      labels.push({ ...best!.point, ...size });
    }
  }
}

function addBadges(
  nodes: ReadonlyMap<PositionKey, GraphNode>,
  links: readonly RepertoireMove[],
  nodeRadius: number,
  angleOf: (key: PositionKey) => number,
) {
  links.forEach((move, index) => {
    for (const [key, partner] of [
      [move.from, move.to],
      [move.to, move.from],
    ] as const) {
      nodes.get(key)!.badges.push({ number: index + 1, move, partner, x: 0, y: 0 });
    }
  });

  const distance = nodeRadius + BADGE_OFFSET;
  const step = BADGE_SPACING / distance;
  for (const node of nodes.values()) {
    node.badges.forEach((badge, index) => {
      // Fan out from the side of the node, away from its edges.
      const offset = Math.ceil(index / 2) * (index % 2 === 0 ? 1 : -1) * step;
      const { x, y } = polar(angleOf(node.key) - Math.PI / 2 + offset, distance);
      badge.x = node.x + x;
      badge.y = node.y + y;
    });
  }
}

function polar(angle: number, radius: number): Point {
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
}
