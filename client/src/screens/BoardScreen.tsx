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
import { LineMoves } from '../panels/LineMoves.tsx';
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
    <div className="board-layout">
      <div className="board-columns">
        {/* The space below is kept free for another feature. */}
        <section className="left-panel" aria-label="Position">
          <div className="next-moves" role="group" aria-label="Repertoire moves from here">
            <span className="muted">
              {nextMoves.length > 0
                ? 'Repertoire moves:'
                : inRepertoire
                  ? 'No repertoire moves from here yet.'
                  : 'This position is not in the repertoire.'}
            </span>
            {nextMoves.map((move) => (
              <button key={move.id} type="button" onClick={() => playMove(move)}>
                {move.san}
              </button>
            ))}
          </div>
          <div className="line-actions">
            <button
              type="button"
              className="primary"
              disabled={newMoveCount === 0}
              onClick={() => onRepertoireChange(addLine(repertoire, playedMoves))}
            >
              {newMoveCount === 0
                ? 'Add position'
                : `Add position (${plural(newMoveCount, 'new move')})`}
            </button>
            <button
              type="button"
              className="danger"
              disabled={!inRepertoire || position === START_KEY}
              onClick={() => setConfirmingDelete(true)}
            >
              Delete position
            </button>
          </div>
        </section>

        <div className="board-column">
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
          <EnginePanel
            result={engine}
            onRetry={retryEngine}
            ply={line.cursor}
            onPlay={(sans) => onLineChange(playMoves(position, sans).reduce(play, line))}
          />

          <section className="line-panel" aria-label="Current line">
            {line.moves.length === 0 ? (
              <p className="line muted">Play moves on the board, then add the position.</p>
            ) : (
              <LineMoves
                moves={line.moves}
                cursor={line.cursor}
                repertoire={repertoire}
                onGoTo={(cursor) => onLineChange(goTo(line, cursor))}
              />
            )}
          </section>

          <ExplorerPanel position={position} repertoire={repertoire} onPlay={playMove} />
        </div>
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
