import { useCallback, useEffect, useState } from 'react';
import { PlayableBoard } from '../board/PlayableBoard.tsx';
import { Dialog } from '../components/Dialog.tsx';
import { currentPosition, goTo, type Line, play, withoutPositions } from '../core/line.ts';
import { START_KEY } from '../core/position.ts';
import { addLine, deletePosition, movesFrom, positionsRemovedWith } from '../core/repertoire.ts';
import type { Repertoire, RepertoireMove } from '../core/types.ts';
import { EnginePanel } from '../panels/EnginePanel.tsx';
import { ExplorerPanel } from '../panels/ExplorerPanel.tsx';

interface BoardScreenProps {
  repertoire: Repertoire;
  line: Line;
  onLineChange: (line: Line) => void;
  onRepertoireChange: (repertoire: Repertoire) => void;
}

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;

export function BoardScreen({ repertoire, line, onLineChange, onRepertoireChange }: BoardScreenProps) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const position = currentPosition(line);
  const inRepertoire = repertoire.positions.has(position);
  const nextMoves = movesFrom(repertoire, position);
  const newMoveCount = new Set(
    line.moves.filter((move) => !repertoire.moves.has(move.id)).map((move) => move.id),
  ).size;

  const playMove = useCallback(
    (move: RepertoireMove) => onLineChange(play(line, move)),
    [line, onLineChange],
  );

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement;
      if (target.closest('input, select, dialog') || event.altKey || event.ctrlKey || event.metaKey) {
        return;
      }
      const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (!step) return;
      event.preventDefault();
      onLineChange(goTo(line, line.cursor + step));
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [line, onLineChange]);

  function deleteCurrent() {
    const removed = positionsRemovedWith(repertoire, position);
    setConfirmingDelete(false);
    onLineChange(withoutPositions(line, removed));
    onRepertoireChange(deletePosition(repertoire, position));
  }

  return (
    <div className="board-screen">
      <div>
        <PlayableBoard
          position={position}
          orientation={repertoire.side}
          lastMove={line.moves[line.cursor - 1]}
          onMove={playMove}
        />
        <div className="toolbar">
          <button type="button" disabled={line.cursor === 0} onClick={() => onLineChange(goTo(line, 0))}>
            Reset
          </button>
          <button
            type="button"
            disabled={line.cursor === 0}
            onClick={() => onLineChange(goTo(line, line.cursor - 1))}
          >
            Back
          </button>
          <button
            type="button"
            disabled={line.cursor === line.moves.length}
            onClick={() => onLineChange(goTo(line, line.cursor + 1))}
          >
            Forward
          </button>
        </div>
      </div>

      <div className="side-panel">
        <section aria-label="Current line">
          <h2>Current line</h2>
          {line.moves.length === 0 ? (
            <p className="muted">Play moves on the board, then add the line.</p>
          ) : (
            <ol className="line">
              {line.moves.map((move, index) => (
                // A looping line repeats moves, so only the index is unique.
                <li key={index}>
                  {index % 2 === 0 && <span className="muted">{index / 2 + 1}.</span>}
                  <button
                    type="button"
                    className={repertoire.moves.has(move.id) ? undefined : 'new'}
                    title={repertoire.moves.has(move.id) ? undefined : 'Not in the repertoire yet'}
                    aria-current={index === line.cursor - 1 ? 'step' : undefined}
                    onClick={() => onLineChange(goTo(line, index + 1))}
                  >
                    {move.san}
                  </button>
                </li>
              ))}
            </ol>
          )}
          <button
            type="button"
            className="primary"
            disabled={newMoveCount === 0}
            onClick={() => onRepertoireChange(addLine(repertoire, line.moves))}
          >
            {newMoveCount === 0 ? 'Add line' : `Add line (${plural(newMoveCount, 'new move')})`}
          </button>
        </section>

        <section aria-label="Repertoire moves">
          <h2>Repertoire moves from here</h2>
          {nextMoves.length === 0 ? (
            <p className="muted">
              {inRepertoire ? 'None yet.' : 'This position is not in the repertoire.'}
            </p>
          ) : (
            <div className="next-moves">
              {nextMoves.map((move) => (
                <button key={move.id} type="button" onClick={() => playMove(move)}>
                  {move.san}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            className="danger"
            disabled={!inRepertoire || position === START_KEY}
            onClick={() => setConfirmingDelete(true)}
          >
            Delete this position
          </button>
        </section>

        <EnginePanel position={position} ply={line.cursor} />
        <ExplorerPanel position={position} repertoire={repertoire} onPlay={playMove} />
      </div>

      {confirmingDelete && (
        <Dialog
          title="Delete this position?"
          submitLabel="Delete"
          onSubmit={deleteCurrent}
          onClose={() => setConfirmingDelete(false)}
        >
          <p>
            This removes {plural(positionsRemovedWith(repertoire, position).size, 'position')},
            including this one. Positions you can still reach another way are kept.
          </p>
        </Dialog>
      )}
    </div>
  );
}
