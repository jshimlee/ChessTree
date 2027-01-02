import { useCallback, useEffect, useMemo, useState } from 'react';
import { type Arrow, PlayableBoard } from '../board/PlayableBoard.tsx';
import { START_KEY } from '../core/position.ts';
import {
  attempt,
  type Drill,
  pickPath,
  playOpponentMove,
  resultOf,
  retry,
  reveal,
  startDrill,
  turnIn,
} from '../core/training.ts';
import type { Repertoire, RepertoireMove } from '../core/types.ts';
import { numberMoves } from '../panels/format.ts';

const OPPONENT_DELAY_MS = 600;

function newDrill(repertoire: Repertoire): Drill | undefined {
  const path = pickPath(repertoire, Math.random);
  return path && startDrill(repertoire.side, path);
}

interface TrainingScreenProps {
  repertoire: Repertoire;
  /** Opens the last position of a completed line on the board screen. */
  onOpenOnBoard: (path: readonly RepertoireMove[]) => void;
}

export function TrainingScreen({ repertoire, onOpenOnBoard }: TrainingScreenProps) {
  const [drill, setDrill] = useState(() => newDrill(repertoire));

  useEffect(() => {
    if (!drill || turnIn(drill) !== 'opponent') return;
    const timer = setTimeout(() => setDrill(playOpponentMove(drill)), OPPONENT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [drill]);

  // Changes with every attempt, which makes the board take back a refused move.
  const onMove = useCallback(
    (move: RepertoireMove) => setDrill(drill && attempt(drill, repertoire, move)),
    [drill, repertoire],
  );

  const revealedMove = drill?.revealed ? drill.path[drill.played] : undefined;
  const arrows = useMemo<Arrow[]>(
    () => (revealedMove ? [{ move: revealedMove, color: 'green' }] : []),
    [revealedMove],
  );

  if (!drill) {
    return <p>There is nothing to train yet. Add a line with at least one of your own moves.</p>;
  }

  const lastMove = drill.path[drill.played - 1];
  const turn = turnIn(drill);
  return (
    <div className="board-screen">
      <PlayableBoard
        position={lastMove?.to ?? START_KEY}
        orientation={drill.side}
        lastMove={lastMove}
        onMove={onMove}
        locked={turn !== 'user'}
        arrows={arrows}
      />
      <div className="side-panel">
        <section aria-label="Training">
          <h2>{turn === 'finished' ? 'Line complete' : 'Play your move'}</h2>
          <div className="feedback" role="status">
            {turn === 'finished' ? (
              <Result drill={drill} />
            ) : (
              <Feedback drill={drill} onChange={setDrill} />
            )}
          </div>
          {turn === 'finished' && (
            <div className="toolbar">
              <button
                type="button"
                className="primary"
                onClick={() => setDrill(newDrill(repertoire))}
              >
                Another line
              </button>
              <button type="button" onClick={() => onOpenOnBoard(drill.path)}>
                Open on board
              </button>
            </div>
          )}
        </section>
        <section aria-label="Moves so far">
          <h2>Moves so far</h2>
          {drill.played === 0 ? (
            <p className="muted">None yet.</p>
          ) : (
            <MoveList moves={drill.path.slice(0, drill.played)} />
          )}
        </section>
      </div>
    </div>
  );
}

/** One row per full move, with White's and Black's moves in columns. */
function MoveList({ moves }: { moves: readonly RepertoireMove[] }) {
  const rows = Array.from({ length: Math.ceil(moves.length / 2) }, (_, row) =>
    moves.slice(row * 2, row * 2 + 2),
  );
  return (
    <ol className="move-list">
      {rows.map((row, index) => (
        <li key={index}>
          <span className="muted">{index + 1}.</span>
          {row.map((move) => (
            <span key={move.id} className={move === moves.at(-1) ? 'latest' : undefined}>
              {move.san}
            </span>
          ))}
        </li>
      ))}
    </ol>
  );
}

function Feedback({ drill, onChange }: { drill: Drill; onChange: (drill: Drill) => void }) {
  const { feedback, revealed, path, played } = drill;
  if (feedback?.kind === 'wrong') {
    return (
      <>
        <p className="wrong">{feedback.move.san} is not in your repertoire here.</p>
        <div className="toolbar">
          <button type="button" onClick={() => onChange(retry(drill))}>
            Retry
          </button>
          {!revealed && (
            <button type="button" onClick={() => onChange(reveal(drill))}>
              Reveal
            </button>
          )}
        </div>
      </>
    );
  }
  if (feedback?.kind === 'alternative') {
    return (
      <p className="correct">
        {feedback.move.san} is correct too. This line continues with {path[played]!.san}, so play that.
      </p>
    );
  }
  if (revealed) return <p>The move is {path[played]!.san}. Play it to continue.</p>;
  if (feedback) return <p className="correct">{feedback.move.san} is correct.</p>;
  return null;
}

function Result({ drill }: { drill: Drill }) {
  const { total, correct, missed } = resultOf(drill);
  if (missed.length === 0) {
    return <p className="correct">You got every move right the first time.</p>;
  }
  return (
    <>
      <p>
        {correct} of {total} moves right the first time.
      </p>
      <div>To review: {missed.map(({ ply, move }) => numberMoves([move.san], ply)[0]).join(', ')}</div>
    </>
  );
}
