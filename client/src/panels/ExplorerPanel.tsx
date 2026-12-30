import type { ExplorerMove, ExplorerResult } from '../../../shared/api.ts';
import { playMove } from '../core/position.ts';
import { movesFrom } from '../core/repertoire.ts';
import type { PositionKey, Repertoire, RepertoireMove } from '../core/types.ts';
import { ExplorerFilters } from './ExplorerFilters.tsx';
import { percentages } from './format.ts';
import { PanelStatus } from './PanelStatus.tsx';
import { useExplorerFilter } from './useExplorerFilter.ts';
import { usePositionData } from './usePositionData.ts';

/** Narrower parts of the bar have no room for a number. */
const MIN_LABELED_PERCENT = 12;

interface ExplorerPanelProps {
  position: PositionKey;
  repertoire: Repertoire;
  onPlay: (move: RepertoireMove) => void;
}

export function ExplorerPanel({ position, repertoire, onPlay }: ExplorerPanelProps) {
  const [filter, setFilter] = useExplorerFilter();
  const options = new URLSearchParams({
    database: filter.database,
    ...(filter.database === 'lichess' && {
      speeds: filter.speeds.join(),
      ratings: filter.ratings.join(),
    }),
  });
  const [result, retry] = usePositionData<ExplorerResult>('explorer', position, options.toString());
  const known = new Set(movesFrom(repertoire, position).map((move) => move.san));

  function play(san: string) {
    const move = playMove(position, san);
    if (move) onPlay(move);
  }

  return (
    <section aria-label="Opening explorer">
      <h2>Opening explorer</h2>
      <ExplorerFilters filter={filter} onChange={setFilter} />
      {result.status === 'loading' && <PanelStatus message="Loading…" />}
      {result.status === 'failed' && <PanelStatus message={result.message} onRetry={retry} />}
      {result.status === 'ready' && (
        <>
          {result.data.opening && (
            <p>
              {result.data.opening.eco} {result.data.opening.name}
            </p>
          )}
          {result.data.moves.length === 0 ? (
            <PanelStatus
              message={
                filter.database === 'masters'
                  ? 'No master games reached this position.'
                  : 'No Lichess games with these filters reached this position.'
              }
            />
          ) : (
            <table className="explorer">
              <thead>
                <tr>
                  <th>Move</th>
                  <th className="games">Games</th>
                  <th>White / draw / Black</th>
                </tr>
              </thead>
              <tbody>
                {result.data.moves.map((move) => (
                  <tr key={move.san} onClick={() => play(move.san)}>
                    <td>
                      {/* Clicks reach the row, and keyboard users get a real button. */}
                      <button
                        type="button"
                        className={known.has(move.san) ? 'known' : undefined}
                        title={known.has(move.san) ? 'In your repertoire' : undefined}
                      >
                        {move.san}
                      </button>
                    </td>
                    <td className="games">
                      {(move.white + move.draws + move.black).toLocaleString('en-US')}
                    </td>
                    <td>
                      <ResultBar move={move} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </section>
  );
}

function ResultBar({ move }: { move: ExplorerMove }) {
  const [white, draws, black] = percentages([move.white, move.draws, move.black]);
  const parts = { white: white!, draws: draws!, black: black! };
  const description = `White ${white}%, draw ${draws}%, Black ${black}%`;
  return (
    <div className="results" role="img" aria-label={description} title={description}>
      {Object.entries(parts).map(([name, percent]) => (
        <span key={name} className={name} style={{ width: `${percent}%` }}>
          {percent >= MIN_LABELED_PERCENT && `${percent}%`}
        </span>
      ))}
    </div>
  );
}
