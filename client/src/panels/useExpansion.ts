import { useEffect, useEffectEvent, useState } from 'react';
import type { ExplorerResult } from '../../../shared/api.ts';
import { ExpansionQueue, type Explore, idleExpansion } from '../core/ExpansionQueue.ts';
import type { Repertoire, RepertoireMove } from '../core/types.ts';
import { loadPositionData, positionUrl } from './usePositionData.ts';

/** The server refuses requests for a minute after Lichess limits them. */
const PAUSE_MS = 60_000;

/** Lives above the screens, so that searches go on while the user is on the board. */
export function useExpansion(
  repertoire: Repertoire | undefined,
  onExpand: (repertoire: Repertoire, move: RepertoireMove) => void,
) {
  const [queue] = useState(() => new ExpansionQueue(explore));
  const [state, setState] = useState(idleExpansion);
  const expand = useEffectEvent(onExpand);

  useEffect(
    () =>
      queue.listen({
        onChange: setState,
        onExpand: (expanded, move) => expand(expanded, move),
      }),
    [queue],
  );
  useEffect(() => queue.open(repertoire), [queue, repertoire]);

  return { queue, state };
}

export type Expansion = ReturnType<typeof useExpansion>;

const explore: Explore = async (position, options, signal, onPause) => {
  for (;;) {
    const url = positionUrl('explorer', position, options);
    const result = await loadPositionData<ExplorerResult>(url, signal);
    signal.throwIfAborted();
    if (result.status === 'ready') return result.data.moves;
    if (result.code !== 'rate-limited') throw new Error(result.message);
    onPause(true);
    await pause(PAUSE_MS, signal);
    onPause(false);
  }
};

/** Ends early when aborted. */
function pause(milliseconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, milliseconds);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}
