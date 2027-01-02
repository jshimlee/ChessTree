import { useLayoutEffect, useRef } from 'react';
import type { Repertoire, RepertoireMove } from '../core/types.ts';

interface LineMovesProps {
  moves: readonly RepertoireMove[];
  /** How many of the moves have been played on the board. */
  cursor: number;
  repertoire: Repertoire;
  /** Receives the new cursor. Without it, the moves cannot be clicked. */
  onGoTo?: (cursor: number) => void;
}

/** One row per full move, with White's and Black's moves in columns. */
export function LineMoves({ moves, cursor, repertoire, onGoTo }: LineMovesProps) {
  const list = useRef<HTMLOListElement>(null);

  // Keeps the move on the board visible. Unlike scrollIntoView, this never scrolls the page.
  useLayoutEffect(() => {
    const element = list.current;
    if (!element) return;
    const current = element.querySelector('[aria-current]');
    if (!current) {
      element.scrollTop = 0;
      return;
    }
    const outer = element.getBoundingClientRect();
    const inner = current.getBoundingClientRect();
    if (inner.top < outer.top) element.scrollTop += inner.top - outer.top;
    else if (inner.bottom > outer.bottom) element.scrollTop += inner.bottom - outer.bottom;
  }, [moves, cursor]);

  function moveCell(index: number) {
    const move = moves[index];
    if (!move) return null;
    const isKnown = repertoire.moves.has(move.id);
    const props = {
      className: isKnown ? 'move' : 'move new',
      title: isKnown ? undefined : 'Not in the repertoire yet',
      'aria-current': index === cursor - 1 ? ('step' as const) : undefined,
    };
    if (!onGoTo) return <span {...props}>{move.san}</span>;
    return (
      <button type="button" {...props} onClick={() => onGoTo(index + 1)}>
        {move.san}
      </button>
    );
  }

  return (
    <ol className="line" ref={list}>
      {Array.from({ length: Math.ceil(moves.length / 2) }, (_, row) => (
        // A looping line repeats moves, so only the index is unique.
        <li key={row}>
          <span className="muted">{row + 1}.</span>
          {moveCell(row * 2)}
          {moveCell(row * 2 + 1)}
        </li>
      ))}
    </ol>
  );
}
