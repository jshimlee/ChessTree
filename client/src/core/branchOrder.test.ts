import { describe, expect, it } from 'vitest';
import { type LayerEdge, orderBranches, type Placer, spansCross } from './branchOrder.ts';

/** Gives every leaf the same angle, on rings one apart. */
const placeEvenly: Placer = (children) => {
  const leafCount = (node: number): number =>
    children[node]!.reduce((sum, child) => sum + leafCount(child), 0) || 1;
  const angles: number[] = [];
  const place = (node: number, start: number) => {
    angles[node] = ((start + leafCount(node) / 2) / leafCount(0)) * 2 * Math.PI;
    for (const child of children[node]!) {
      place(child, start);
      start += leafCount(child);
    }
  };
  place(0, 0);
  return { angles, ringRadii: children.map((_, ring) => ring) };
};

const order = (rings: number[], edges: LayerEdge[], maxArc = Infinity) =>
  orderBranches(rings, edges, placeEvenly, maxArc);

function hiddenCount(rings: number[], edges: LayerEdge[], maxArc?: number) {
  return edges.length - order(rings, edges, maxArc).drawn.length;
}

const edgeList = (...pairs: [number, number][]): LayerEdge[] =>
  pairs.map(([from, to]) => ({ from, to }));

describe('spansCross', () => {
  it('detects a change of order', () => {
    expect(spansCross([0, 1], [1, 0])).toBe(true);
    expect(spansCross([0, 0], [1, 1])).toBe(false);
  });

  it('allows a shared endpoint', () => {
    expect(spansCross([0, 1], [0, 2])).toBe(false);
    expect(spansCross([0, 1], [2, 1])).toBe(false);
  });

  it('sees crossings on the far side of a full turn', () => {
    expect(spansCross([6, 7], [0.5, 0.5])).toBe(true);
  });
});

describe('orderBranches', () => {
  it('reorders branches so a shared child can be drawn from both parents', () => {
    // 1 and 3 share child 7. Every branch has children, so none can be jumped over.
    const rings = [0, 1, 1, 1, 1, 2, 2, 2, 2, 2];
    const edges = edgeList([0, 1], [0, 2], [0, 3], [0, 4], [1, 5], [1, 7], [2, 6], [3, 7], [3, 8], [4, 9]);
    expect(hiddenCount(rings, edges)).toBe(0);
  });

  it('draws both parents when they are cousins', () => {
    const rings = [0, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 3];
    const edges = edgeList(
      [0, 1], [0, 2], [1, 3], [1, 4], [2, 5], [2, 6],
      [3, 7], [4, 8], [5, 9], [6, 10], [3, 11], [6, 11],
    );
    expect(hiddenCount(rings, edges)).toBe(0);
  });

  it('hides only what it must', () => {
    // Three parents that each share all three children: at most 6 of 9 fit on a ring.
    const rings = [0, 1, 1, 1, 2, 2, 2];
    const edges = edgeList(
      [0, 1], [0, 2], [0, 3],
      [1, 4], [1, 5], [1, 6], [2, 4], [2, 5], [2, 6], [3, 4], [3, 5], [3, 6],
    );
    expect(hiddenCount(rings, edges)).toBe(3);
  });

  it('hides side paths that are too long, but never a main path', () => {
    const rings = [0, 1, 1, 2];
    const edges = edgeList([0, 1], [0, 2], [1, 3], [2, 3]);
    expect(hiddenCount(rings, edges)).toBe(0);
    expect(hiddenCount(rings, edges, 0.1)).toBe(1);
  });

  it('gives the same result every time', () => {
    const rings = [0, 1, 1, 1, 2, 2, 2];
    const edges = edgeList([0, 1], [0, 2], [0, 3], [1, 4], [2, 4], [2, 5], [3, 5], [3, 6], [1, 6], [1, 5]);
    expect(order(rings, edges)).toEqual(order(rings, edges));
  });
});
