import { Chess } from 'chess.js';
import type { Config } from 'chessground/config';
import type { Key } from 'chessground/types';
import { useMemo, useState } from 'react';
import { type BoardMove, keyToFen, playMove, turnOf } from '../core/position.ts';
import type { PositionKey, RepertoireMove, Side } from '../core/types.ts';
import { Board } from './Board.tsx';
import { PromotionPicker } from './PromotionPicker.tsx';

interface PlayableBoardProps {
  position: PositionKey;
  orientation: Side;
  lastMove: RepertoireMove | undefined;
  /** Set a new function after refusing a move, which puts the piece back. */
  onMove: (move: RepertoireMove) => void;
  /** Ignores input, for example while the opponent moves. */
  locked?: boolean;
  /** Shown as an arrow. */
  highlight?: RepertoireMove | undefined;
}

const squares = (move: RepertoireMove) => [move.uci.slice(0, 2), move.uci.slice(2, 4)] as [Key, Key];

/** A board that accepts any legal move for the side to move. */
export function PlayableBoard(props: PlayableBoardProps) {
  const { position, orientation, lastMove, onMove, locked = false, highlight } = props;
  const [promotion, setPromotion] = useState<BoardMove>();
  const turn = turnOf(position);

  const config = useMemo<Config>(() => {
    const chess = new Chess(keyToFen(position));
    const dests = new Map<Key, Key[]>();
    const promotions = new Set<string>();
    for (const move of chess.moves({ verbose: true })) {
      dests.set(move.from, [...(dests.get(move.from) ?? []), move.to]);
      if (move.promotion) promotions.add(move.from + move.to);
    }
    return {
      fen: keyToFen(position),
      orientation,
      turnColor: turn,
      check: chess.inCheck(),
      lastMove: lastMove && squares(lastMove),
      movable: {
        free: false,
        color: promotion || locked ? undefined : turn,
        dests,
        events: {
          after: (from, to) => {
            if (promotions.has(from + to)) {
              setPromotion({ from, to });
              return;
            }
            const move = playMove(position, { from, to });
            if (move) onMove(move);
          },
        },
      },
      drawable: {
        autoShapes: highlight
          ? [{ orig: squares(highlight)[0], dest: squares(highlight)[1], brush: 'green' }]
          : [],
      },
    };
  }, [position, orientation, turn, lastMove, onMove, promotion, locked, highlight]);

  return (
    <div className="board-frame">
      <Board config={config} />
      {promotion && (
        <PromotionPicker
          color={turn}
          onCancel={() => setPromotion(undefined)}
          onPick={(piece) => {
            setPromotion(undefined);
            const move = playMove(position, { ...promotion, promotion: piece });
            if (move) onMove(move);
          }}
        />
      )}
    </div>
  );
}
