import type { ExplorerFilter, ExplorerMove, ExplorerResult } from '../../../shared/api.ts';
import { playMove } from '../core/position.ts';
import { movesFrom } from '../core/repertoire.ts';
import type { PositionKey, Repertoire, RepertoireMove, Side } from '../core/types.ts';
import { type Accounts, hasBoth, onSites, useAccounts } from '../storage/useAccounts.ts';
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

export function ExplorerPanel(props: ExplorerPanelProps) {
  const [filter, setFilter] = useExplorerFilter();
  const [accounts] = useAccounts();
  return (
    <section className="explorer-panel" aria-label="Opening explorer">
      <h2>Opening explorer</h2>
      <div className="explorer-box">
        <ExplorerFilters filter={filter} onChange={setFilter} canChooseSites={hasBoth(accounts)} />
        {filter.database === 'player' && !accounts.lichess && !accounts.chesscom ? (
          <PanelStatus message="Add your Lichess or Chess.com username on the Account screen to see your own games here." />
        ) : (
          <ExplorerResults {...props} filter={filter} accounts={onSites(accounts, filter.sites)} />
        )}
      </div>
    </section>
  );
}

interface ExplorerResultsProps extends ExplorerPanelProps {
  filter: ExplorerFilter;
  accounts: Accounts;
}

function ExplorerResults({
  position,
  repertoire,
  onPlay,
  filter,
  accounts,
}: ExplorerResultsProps) {
  // The user's games as the other side say nothing about this repertoire.
  const { side } = repertoire;
  const options = new URLSearchParams({
    database: filter.database,
    ...(filter.database !== 'masters' && { speeds: filter.speeds.join() }),
    ...(filter.database === 'lichess' && { ratings: filter.ratings.join() }),
    ...(filter.database === 'player' && {
      lichessPlayer: accounts.lichess,
      chesscomPlayer: accounts.chesscom,
      side,
    }),
  });
  const [result, retry] = usePositionData<ExplorerResult>('explorer', position, options.toString());
  const known = new Set(movesFrom(repertoire, position).map((move) => move.san));

  function play(san: string) {
    const move = playMove(position, san);
    if (move) onPlay(move);
  }

  return (
    <>
      {result.status === 'loading' && <PanelStatus message="Loading…" />}
      {result.status === 'failed' && <PanelStatus message={result.message} onRetry={retry} />}
      {result.status === 'ready' && (
        <>
          {result.data.indexing && (
            <PanelStatus message="Lichess is still collecting your games. The numbers will grow." />
          )}
          {result.data.notice && (
            <PanelStatus message={result.data.notice} onRetry={retry} />
          )}
          {result.data.opening && (
            <p>
              {result.data.opening.eco} {result.data.opening.name}
            </p>
          )}
          {result.data.moves.length === 0 ? (
            !result.data.indexing && <PanelStatus message={noGames(filter, side)} />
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
    </>
  );
}

function noGames({ database }: ExplorerFilter, side: Side): string {
  switch (database) {
    case 'masters':
      return 'No master games reached this position.';
    case 'lichess':
      return 'No Lichess games with these filters reached this position.';
    case 'player':
      return `None of your games as ${side === 'white' ? 'White' : 'Black'} with these filters reached this position.`;
  }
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
