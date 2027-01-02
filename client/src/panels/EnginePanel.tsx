import type { EngineResult } from '../../../shared/api.ts';
import { favorsWhite, formatScore, numberMoves } from './format.ts';
import { PanelStatus } from './PanelStatus.tsx';
import type { PositionData } from './usePositionData.ts';

const sources = { lichess: 'Lichess cloud', stockfish: 'Local Stockfish' };

interface EnginePanelProps {
  result: PositionData<EngineResult>;
  onRetry: () => void;
  /** Half-moves played on the board, for move numbers. */
  ply: number;
  /** Receives the moves of a line from the position on the board up to the clicked one. */
  onPlay: (sans: string[]) => void;
}

export function EnginePanel({ result, onRetry, ply, onPlay }: EnginePanelProps) {
  return (
    <section className="engine-panel" aria-label="Engine">
      <div className="panel-title">
        <h2>Engine</h2>
        {result.status === 'ready' && (
          <span className="muted">
            {sources[result.data.source]}, depth {result.data.depth}
          </span>
        )}
      </div>
      {result.status === 'loading' && <PanelStatus message="Analyzing…" />}
      {result.status === 'failed' && <PanelStatus message={result.message} onRetry={onRetry} />}
      {result.status === 'ready' && (
        <ol className="engine-lines">
          {result.data.lines.map(({ score, moves }, index) => {
            const labels = numberMoves(moves, ply);
            return (
              <li key={index}>
                <span className={`score ${favorsWhite(score) ? 'white' : 'black'}`}>
                  {formatScore(score)}
                </span>
                <span className="moves" title={labels.join(' ')}>
                  {labels.map((label, played) => (
                    // Different moves can have the same label, so only the index is unique.
                    <button
                      key={played}
                      type="button"
                      onClick={() => onPlay(moves.slice(0, played + 1))}
                    >
                      {label}
                    </button>
                  ))}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
