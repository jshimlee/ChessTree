import { useEffect, useMemo } from 'react';
import { canExpand } from '../core/expansion.ts';
import type { ExpansionState } from '../core/ExpansionQueue.ts';
import type { Repertoire } from '../core/types.ts';
import { GameChoices } from './ExplorerFilters.tsx';
import { plural } from './format.ts';
import { PanelStatus } from './PanelStatus.tsx';
import type { Expansion } from './useExpansion.ts';
import { useExplorerFilter } from './useExplorerFilter.ts';

interface ExpandPanelProps {
  repertoire: Repertoire;
  expansion: Expansion;
}

/** Adds the move the opponent is most likely to play that the repertoire does not cover yet. */
export function ExpandPanel({ repertoire, expansion: { queue, state } }: ExpandPanelProps) {
  const [filter, setFilter] = useExplorerFilter();
  const isPossible = useMemo(() => canExpand(repertoire), [repertoire]);
  const options = new URLSearchParams({
    database: 'lichess',
    speeds: filter.speeds.join(),
    ratings: filter.ratings.join(),
  }).toString();
  const message = state.options === options ? describe(state) : undefined;

  // A move found after the user leaves the graph must not take them off another screen.
  useEffect(() => () => queue.stopWaiting(), [queue]);

  return (
    <details className="graph-panel">
      <summary>Expand Repertoire</summary>
      <p className="muted">
        Adds the opponent move you are most likely to face that your lines do not cover yet.
      </p>
      <fieldset disabled={state.isWaiting} aria-label="Games to count">
        <GameChoices filter={filter} onChange={(next) => setFilter({ ...filter, ...next })} />
      </fieldset>
      {!isPossible && <PanelStatus message="Add your first move on the board first." />}
      {isPossible && message && <PanelStatus message={message} />}
      {state.isWaiting ? (
        <button type="button" onClick={() => queue.stop()}>
          Stop
        </button>
      ) : (
        <button
          type="button"
          className="primary"
          disabled={!isPossible}
          onClick={() => queue.request(options)}
        >
          Add most likely position
        </button>
      )}
    </details>
  );
}

function describe({ status, isWaiting, isPaused, lookedUp, message }: ExpansionState) {
  switch (status) {
    case 'idle':
      return undefined;
    case 'searching':
      if (isPaused) return 'Lichess is limiting requests. The search continues in about a minute.';
      return `${isWaiting ? 'Searching.' : 'Preparing the next position.'} Looked up ${plural(lookedUp, 'position')}.`;
    case 'ready':
      return 'The next position is ready.';
    case 'none':
      return 'No Lichess games with these filters leave your lines with an opponent move.';
    case 'failed':
      return message;
  }
}
