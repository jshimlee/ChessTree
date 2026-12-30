import { describe, expect, it } from 'vitest';
import loopPgn from '../../../examples/loop-black.pgn?raw';
import transpositionsPgn from '../../../examples/transpositions-white.pgn?raw';
import { BADGE_RADIUS, edgeLabelSize, type GraphLayout, layoutGraph, pathTo, type Point } from './graphLayout.ts';
import { importPgn } from './pgnImport.ts';
import { START_KEY } from './position.ts';
import { createRepertoire } from './repertoire.ts';
import { keyAfter, randomKnightRepertoire, withLines } from './testing.ts';
import type { MoveGraph } from './types.ts';

const empty = createRepertoire('Test', 'white');
const graphs: [string, MoveGraph][] = [
  ['an empty repertoire', empty],
  ['a single line', withLines(empty, 'e4 e5 Nf3 Nc6 Bb5')],
  ['the transposition example', importPgn(transpositionsPgn).graph],
  ['the loop example', importPgn(loopPgn).graph],
  ['a loop to the start', withLines(empty, 'Nf3 Nf6 Ng1 Ng8', 'e4')],
  ['a wide repertoire', withLines(empty, ...'a3 a4 b3 b4 c3 c4 d3 d4 e3 e4 f3 f4 g3 g4 h3 h4 Na3 Nc3 Nf3 Nh3'.split(' ').flatMap((move) => [`${move} e5`, `${move} d5`, `${move} c5`]))],
  ['a dense random graph', randomKnightRepertoire(1, 25)],
  ['another dense random graph', randomKnightRepertoire(2, 12)],
];

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

function segmentsCross(a: Point, b: Point, c: Point, d: Point) {
  const side = (p: Point, q: Point, r: Point) => {
    const area = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
    // Opposite spokes are collinear up to rounding.
    return Math.abs(area) < 1e-6 ? 0 : Math.sign(area);
  };
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}

function crossings({ edges }: GraphLayout) {
  const found: string[] = [];
  edges.forEach((first, index) => {
    for (const second of edges.slice(index + 1)) {
      // Edges of one node overlap where they enter it, which is not a crossing.
      const shared = first.move.from === second.move.from || first.move.to === second.move.to;
      const trim = (points: Point[]) => (shared ? points.slice(2, -2) : points);
      const [a, b] = [trim(first.points), trim(second.points)];
      for (let i = 1; i < a.length; i++) {
        for (let j = 1; j < b.length; j++) {
          if (segmentsCross(a[i - 1]!, a[i]!, b[j - 1]!, b[j]!)) {
            found.push(`${first.move.id} x ${second.move.id}`);
          }
        }
      }
    }
  });
  return found;
}

describe.each(graphs)('layout of %s', (_, graph) => {
  const layout = layoutGraph(graph);
  const nodes = [...layout.nodes.values()];

  it('places every position, with the start in the center', () => {
    expect(new Set(layout.nodes.keys())).toEqual(new Set(graph.positions));
    expect(layout.nodes.get(START_KEY)).toMatchObject({ x: 0, y: 0, ring: 0, label: 'Start' });
  });

  it('puts every node of a ring at the same distance from the center', () => {
    for (const node of nodes) {
      expect(distance(node, { x: 0, y: 0 })).toBeCloseTo(layout.ringRadii[node.ring]!);
    }
    const gaps = layout.ringRadii.slice(1).map((radius, index) => radius - layout.ringRadii[index]!);
    for (const gap of gaps) expect(gap).toBeCloseTo(gaps[0]!);
  });

  it('labels exactly the edges that are not on a main path', () => {
    for (const { move, label } of layout.edges) {
      const onMainPath = layout.nodes.get(move.to)!.parentMove === move;
      expect(label === undefined).toBe(onMainPath);
    }
  });

  it('keeps edge labels off nodes and other labels', () => {
    const labels = layout.edges.flatMap(({ move, label }) =>
      label ? [{ ...label, ...edgeLabelSize(move.san), san: move.san }] : [],
    );
    const covering = labels.flatMap((label, index) => [
      ...nodes
        .filter(
          (node) =>
            Math.hypot(
              Math.max(0, Math.abs(label.x - node.x) - label.width / 2),
              Math.max(0, Math.abs(label.y - node.y) - label.height / 2),
            ) < layout.nodeRadius,
        )
        .map((node) => [label.san, node.label]),
      ...labels
        .slice(index + 1)
        .filter(
          (other) =>
            Math.abs(label.x - other.x) < (label.width + other.width) / 2 &&
            Math.abs(label.y - other.y) < (label.height + other.height) / 2,
        )
        .map((other) => [label.san, other.san]),
    ]);
    expect(covering).toEqual([]);
  });

  it('keeps nodes and badges apart', () => {
    const circles = nodes.flatMap((node) => [
      { owner: node.key, x: node.x, y: node.y, radius: layout.nodeRadius, badge: false },
      ...node.badges.map(({ x, y }) => ({ owner: node.key, x, y, radius: BADGE_RADIUS, badge: true })),
    ]);
    const overlaps = circles.flatMap((a, index) =>
      circles
        .slice(index + 1)
        // A badge sits on the outline of its own node.
        .filter((b) => a.owner !== b.owner || a.badge === b.badge)
        .filter((b) => distance(a, b) <= a.radius + b.radius)
        .map((b) => [a.owner, b.owner]),
    );
    expect(overlaps).toEqual([]);
  });

  it('draws only outward edges between neighboring rings, without crossings', () => {
    for (const { move } of layout.edges) {
      expect(layout.nodes.get(move.to)!.ring).toBe(layout.nodes.get(move.from)!.ring + 1);
    }
    expect(crossings(layout)).toEqual([]);
  });

  it('keeps edges clear of unrelated nodes', () => {
    const touching = layout.edges.flatMap(({ move, points }) =>
      nodes
        .filter(({ key }) => key !== move.from && key !== move.to)
        .filter((node) => points.some((point) => distance(point, node) <= layout.nodeRadius))
        .map((node) => [move.id, node.key]),
    );
    expect(touching).toEqual([]);
  });

  it('includes nodes and edges in its bounds', () => {
    const { left, top, right, bottom } = layout.bounds;
    const outside = [...nodes, ...layout.edges.flatMap((edge) => edge.points)].filter(
      ({ x, y }) => x < left || x > right || y < top || y > bottom,
    );
    expect(outside).toEqual([]);
  });

  it('shows every move exactly once, as an edge or as a badge on both ends', () => {
    const badges = nodes.flatMap((node) => node.badges.map((badge) => ({ ...badge, owner: node.key })));
    for (const move of graph.moves.values()) {
      const ends = badges.filter((badge) => badge.move.id === move.id);
      if (layout.edges.some((edge) => edge.move.id === move.id)) {
        expect(ends).toEqual([]);
      } else {
        expect(ends.map((end) => end.owner).sort()).toEqual([move.from, move.to].sort());
        expect(ends[0]!.number).toBe(ends[1]!.number);
        expect(ends[0]!.partner).toBe(ends[1]!.owner);
      }
    }
    expect(new Set(badges.map((badge) => badge.number)).size).toBe(badges.length / 2);
  });

  it('connects every node to the center by a shortest drawn path', () => {
    for (const node of nodes) {
      const path = pathTo(layout, node.key);
      expect(path).toHaveLength(node.ring);
      if (path.length > 0) {
        expect(path[0]!.from).toBe(START_KEY);
        expect(path.at(-1)!.to).toBe(node.key);
      }
    }
  });
});

describe('labels', () => {
  it('names a merged node after its main path and labels the side path', () => {
    const { nodes, edges } = layoutGraph(
      withLines(empty, 'd4 Nf6 c4 e6 Nf3', 'd4 Nf6 Nf3 e6 c4'),
    );
    const merged = nodes.get(keyAfter('d4 Nf6 c4 e6 Nf3'))!;
    expect(merged.label).toBe('Nf3');
    const labeled = edges.filter((edge) => edge.label);
    expect(labeled.map(({ move }) => [move.san, move.to])).toEqual([['c4', merged.key]]);
  });

  it('uses badges when the side path would sweep across the graph', () => {
    const { nodes, edges } = layoutGraph(withLines(empty, 'd4 Nf6 c4', 'c4 Nf6 d4'));
    expect(edges.filter((edge) => edge.label)).toEqual([]);
    expect(nodes.get(keyAfter('d4 Nf6 c4'))!.badges).toHaveLength(1);
  });

  it('says who moved', () => {
    const { nodes } = layoutGraph(withLines(empty, 'e4 e5'));
    expect(nodes.get(keyAfter('e4'))!.movedBy).toBe('white');
    expect(nodes.get(keyAfter('e4 e5'))!.movedBy).toBe('black');
  });
});

describe('examples', () => {
  it('has a loop back to an earlier position', () => {
    const { nodes } = layoutGraph(importPgn(loopPgn).graph);
    const inward = [...nodes.values()].flatMap((node) =>
      node.badges.filter(({ move }) => move.from === node.key && nodes.get(move.to)!.ring < node.ring),
    );
    expect(inward.map(({ move }) => move.san)).toContain('Nf3');
  });
});
