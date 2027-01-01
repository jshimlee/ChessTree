import { describe, expect, it } from 'vitest';
import { createRepertoire } from '../core/repertoire.ts';
import { withLines } from '../core/testing.ts';
import type { RepertoireEntry, RepertoireStore } from './RepertoireStore.ts';
import { SaveQueue, type SaveStatus } from './SaveQueue.ts';
import { fromSaved, toSaved } from './ServerRepertoireStore.ts';

describe('saved repertoires', () => {
  it.each([
    [[]],
    // A transposition, and a loop back to the start.
    [['d4 Nf6 c4', 'c4 Nf6 d4 e6', 'Nf3 Nf6 Ng1 Ng8']],
  ])('load as they were with lines %o', (lines) => {
    const repertoire = withLines(createRepertoire('Test', 'black'), ...lines);
    const json = JSON.stringify(toSaved({ repertoire, exported: false }));
    const loaded = fromSaved(JSON.parse(json));
    expect(loaded).toEqual({ repertoire, exported: false });
    expect([...loaded.repertoire.moves.keys()]).toEqual([...repertoire.moves.keys()]);
  });
});

describe('SaveQueue', () => {
  const original = createRepertoire('1', 'white');
  const version = (name: string): RepertoireEntry => ({
    repertoire: { ...original, name },
    exported: false,
  });

  function setUp() {
    const calls: string[] = [];
    const statuses: SaveStatus['state'][] = [];
    const server = { down: false };
    const call = async (name: string) => {
      calls.push(name);
      await Promise.resolve();
      if (server.down) throw new Error('Down.');
    };
    const store: RepertoireStore = {
      list: async () => [],
      save: ({ repertoire }) => call(repertoire.name),
      remove: () => call('remove'),
    };
    const queue = new SaveQueue(store, ({ state }) => statuses.push(state));
    const settle = () => new Promise((resolve) => setTimeout(resolve));
    return { calls, statuses, server, queue, settle };
  }

  it('saves only the latest of the changes made during a save', async () => {
    const { calls, statuses, queue, settle } = setUp();
    for (const name of ['a', 'b', 'c']) queue.save(version(name));
    await settle();
    expect(calls).toEqual(['a', 'c']);
    expect(statuses).toEqual(['saving', 'saved']);
  });

  it('removes a repertoire that was still being saved', async () => {
    const { calls, queue, settle } = setUp();
    queue.save(version('a'));
    queue.remove(original.id);
    await settle();
    expect(calls).toEqual(['a', 'remove']);
  });

  it('keeps changes after a failure until they are saved', async () => {
    const { calls, statuses, server, queue, settle } = setUp();
    server.down = true;
    queue.save(version('a'));
    await settle();
    expect(statuses.at(-1)).toBe('failed');
    server.down = false;
    void queue.retry();
    await settle();
    expect(calls).toEqual(['a', 'a']);
    expect(statuses.at(-1)).toBe('saved');
  });
});
