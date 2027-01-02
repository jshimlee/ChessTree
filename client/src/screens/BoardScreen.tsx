import { useCallback, useEffect, useMemo, useState } from 'react';
import type { EngineResult } from '../../../shared/api.ts';
import { type ArrowKind, arrowKinds, arrowsFor } from '../board/arrows.ts';
import { PlayableBoard } from '../board/PlayableBoard.tsx';
import { useShownArrows } from '../board/useShownArrows.ts';
import { Choices } from '../components/Choices.tsx';
import { Dialog } from '../components/Dialog.tsx';
import { currentPosition, goTo, type Line, play, withoutPositions } from '../core/line.ts';
import { playMoves, START_KEY } from '../core/position.ts';
import { addLine, deletePosition, movesFrom, positionsRemovedWith } from '../core/repertoire.ts';
import type { Repertoire, RepertoireMove } from '../core/types.ts';
import { EnginePanel } from '../panels/EnginePanel.tsx';
import { EvalBar } from '../panels/EvalBar.tsx';
import { ExplorerPanel } from '../panels/ExplorerPanel.tsx';
import { plural } from '../panels/format.ts';
import { usePositionData } from '../panels/usePositionData.ts';

const arrowLabels: Record<ArrowKind, string> = { repertoire: 'Repertoire', engine: 'Stockfish' };

interface BoardScreenProps {
  repertoire: Repertoire;
  line: Line;
  onLineChange: (line: Line) => void;
  onRepertoireChange: (repertoire: Repertoire) => void;
}

export function BoardScreen({ repertoire, line, onLineChange, onRepertoireChange }: BoardScreenProps) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const position = currentPosition(line);
  const inRepertoire = repertoire.positions.has(position);
  const nextMoves = movesFrom(repertoire, position);
  const playedMoves = line.moves.slice(0, line.cursor);
  const newMoveCount = new Set(
    playedMoves.filter((move) => !repertoire.moves.has(move.id)).map((move) => move.id),
  ).size;

  const [engine, retryEngine] = usePositionData<EngineResult>('engine', position);
  const bestSan = engine.status === 'ready' ? engine.data.lines[0]?.moves[0] : undefined;
  const [shownArrows, setShownArrows] = useShownArrows();
  const arrows = useMemo(
    () => arrowsFor(repertoire, position, bestSan, shownArrows),
    [repertoire, position, bestSan, shownArrows],
  );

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
        <div className="board-with-eval">
          <EvalBar position={position} result={engine} orientation={repertoire.side} />
          <PlayableBoard
            position={position}
            orientation={repertoire.side}
            lastMove={line.moves[line.cursor - 1]}
            onMove={playMove}
            arrows={arrows}
          />
        </div>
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
          <Choices
            label="Arrows"
            options={arrowKinds}
            selected={shownArrows}
            labelOf={(kind) => arrowLabels[kind]}
            onChange={setShownArrows}
            allowNone
          />
        </div>
      </div>

      <div className="side-panel">
        <section aria-label="Current line">
          <h2>Current line</h2>
          {line.moves.length === 0 ? (
            <p className="muted">Play moves on the board, then add the position.</p>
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
            onClick={() => onRepertoireChange(addLine(repertoire, playedMoves))}
          >
            {newMoveCount === 0 ? 'Add position' : `Add position (${plural(newMoveCount, 'new move')})`}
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

        <EnginePanel
          result={engine}
          onRetry={retryEngine}
          ply={line.cursor}
          onPlay={(sans) => onLineChange(playMoves(position, sans).reduce(play, line))}
        />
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
