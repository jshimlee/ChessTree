import { beforeEach, describe, expect, it } from 'vitest';
import type { ExplorerMove } from '../../../shared/api.ts';
import { ExpansionQueue, type ExpansionState } from './ExpansionQueue.ts';
import { createRepertoire } from './repertoire.ts';
import { keyAfter, withLines } from './testing.ts';
import type { PositionKey, Repertoire } from './types.ts';

const games = new Map<PositionKey, Record<string, number>>([
  [keyAfter('e4'), { e5: 50, c5: 30, e6: 12, c6: 8 }],
  [keyAfter('e4 e5 Nf3'), { Nc6: 40, d6: 10 }],
]);

let queue: ExpansionQueue;
let state: ExpansionState;
let repertoire: Repertoire;
let added: string[];
/** The position and options of every request. */
let asked: [PositionKey, string][];
let failure: Error | undefined;

/** Lets a search finish. Its answers are all immediate. */
const settle = () => new Promise((resolve) => setTimeout(resolve));

function edit(...lines: string[]) {
  repertoire = withLines(repertoire, ...lines);
  queue.open(repertoire);
}

beforeEach(() => {
  added = [];
  asked = [];
  failure = undefined;
  repertoire = withLines(createRepertoire('White', 'white'), 'e4');
  queue = new ExpansionQueue(async (position, options) => {
    asked.push([position, options]);
    if (failure) throw failure;
    return Object.entries(games.get(position) ?? {}).map(
      ([san, white]): ExplorerMove => ({ san, white, draws: 0, black: 0 }),
    );
  });
  queue.listen({
    onChange: (next) => (state = next),
    onExpand: (next, move) => {
      added.push(move.san);
      repertoire = next;
      queue.open(next);
    },
  });
  queue.open(repertoire);
});

describe('ExpansionQueue', () => {
  it('does nothing until asked', async () => {
    edit('e4 e5');
    await settle();
    expect(asked).toEqual([]);
  });

  it('adds the first move and gets the second ready', async () => {
    queue.request('a');
    expect(state).toMatchObject({ status: 'searching', isWaiting: true });
    await settle();
    expect(added).toEqual(['e5']);
    expect(state).toMatchObject({ status: 'ready', isWaiting: false });
    expect(asked).toEqual([[keyAfter('e4'), 'a']]);
  });

  it('adds the ready move at once, then searches for the next', async () => {
    queue.request('a');
    await settle();
    queue.request('a');
    expect(added).toEqual(['e5', 'c5']);
    expect(state).toMatchObject({ status: 'searching', isWaiting: false });
    await settle();
    expect(state.status).toBe('ready');
    queue.request('a');
    expect(added).toEqual(['e5', 'c5', 'e6']);
  });

  it('searches again after an edit, which can change the next move', async () => {
    queue.request('a');
    await settle();
    edit('e4 e5 Nf3');
    await settle();
    expect(added).toEqual(['e5']);
    queue.request('a');
    expect(added).toEqual(['e5', 'Nc6']);
    // Nothing is asked twice.
    expect(asked).toEqual([
      [keyAfter('e4'), 'a'],
      [keyAfter('e4 e5 Nf3'), 'a'],
    ]);
  });

  it('joins a search that is already running', async () => {
    queue.request('a');
    await settle();
    edit('e4 e5 Nf3');
    queue.request('a');
    await settle();
    expect(added).toEqual(['e5', 'Nc6']);
    expect(asked).toHaveLength(2);
  });

  it('does not use a move found for other games', async () => {
    queue.request('a');
    await settle();
    queue.request('b');
    expect(added).toEqual(['e5']);
    await settle();
    expect(added).toEqual(['e5', 'c5']);
    expect(asked.map(([, options]) => options)).toEqual(['a', 'b']);
  });

  it('keeps the result when the user stops waiting, and drops it on stop', async () => {
    queue.request('a');
    queue.stopWaiting();
    await settle();
    expect(added).toEqual([]);
    expect(state.status).toBe('ready');

    edit('e4 e5');
    queue.stop();
    await settle();
    expect(state.status).toBe('idle');
  });

  it('keeps results apart by repertoire', async () => {
    queue.request('a');
    queue.open(createRepertoire('Other', 'black'));
    await settle();
    expect(state.status).toBe('idle');
    queue.open(repertoire);
    await settle();
    expect(added).toEqual([]);
    expect(state.status).toBe('ready');
  });

  it('reports a failure once and tries again when asked', async () => {
    failure = new Error('No luck.');
    queue.request('a');
    await settle();
    expect(state).toMatchObject({ status: 'failed', message: 'No luck.', isWaiting: false });
    expect(asked).toHaveLength(1);
    failure = undefined;
    queue.request('a');
    await settle();
    expect(added).toEqual(['e5']);
  });

  it('says when there is nothing left to add', async () => {
    edit('e4 e5', 'e4 c5', 'e4 e6');
    queue.request('a');
    await settle();
    expect(added).toEqual(['c6']);
    expect(state.status).toBe('none');
  });
});
