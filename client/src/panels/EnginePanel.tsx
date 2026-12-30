import type { EngineResult } from '../../../shared/api.ts';
import type { PositionKey } from '../core/types.ts';
import { favorsWhite, formatScore, numberMoves } from './format.ts';
import { PanelStatus } from './PanelStatus.tsx';
import { usePositionData } from './usePositionData.ts';

const sources = { lichess: 'Lichess cloud', stockfish: 'Local Stockfish' };

interface EnginePanelProps {
  position: PositionKey;
  /** Half-moves played on the board, for move numbers. */
  ply: number;
}

export function EnginePanel({ position, ply }: EnginePanelProps) {
  const [result, retry] = usePositionData<EngineResult>('engine', position);

  return (
    <section aria-label="Engine">
      <div className="panel-title">
        <h2>Engine</h2>
        {result.status === 'ready' && (
          <span className="muted">
            {sources[result.data.source]}, depth {result.data.depth}
          </span>
        )}
      </div>
      {result.status === 'loading' && <PanelStatus message="Analyzing…" />}
      {result.status === 'failed' && <PanelStatus message={result.message} onRetry={retry} />}
      {result.status === 'ready' && (
        <ol className="engine-lines">
          {result.data.lines.map(({ score, moves }, index) => {
            const text = numberMoves(moves, ply);
            return (
              <li key={index}>
                <span className={`score ${favorsWhite(score) ? 'white' : 'black'}`}>
                  {formatScore(score)}
                </span>
                <span className="moves" title={text}>
                  {text}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
