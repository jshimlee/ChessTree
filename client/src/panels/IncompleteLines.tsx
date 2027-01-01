import type { RepertoireMove } from '../core/types.ts';
import { numberMoves } from './format.ts';

interface IncompleteLinesProps {
  /** Each from the start to an opponent's move without an answer. */
  lines: RepertoireMove[][];
  onOpen: (line: RepertoireMove[]) => void;
}

export function IncompleteLines({ lines, onOpen }: IncompleteLinesProps) {
  if (lines.length === 0) return null;
  return (
    <details className="graph-panel">
      <summary>Incomplete lines ({lines.length})</summary>
      <p className="muted">These end with your opponent's move. Open one to add your answer.</p>
      <ul className="incomplete-lines">
        {lines.map((line) => (
          <li key={line.at(-1)!.to}>
            <button type="button" onClick={() => onOpen(line)}>
              {numberMoves(line.map((move) => move.san), 0).join(' ')}
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}
