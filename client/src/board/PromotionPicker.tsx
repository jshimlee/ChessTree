import { createElement } from 'react';
import type { Side } from '../core/types.ts';

const pieces = { q: 'queen', r: 'rook', b: 'bishop', n: 'knight' };

interface PromotionPickerProps {
  color: Side;
  onPick: (piece: string) => void;
  onCancel: () => void;
}

export function PromotionPicker({ color, onPick, onCancel }: PromotionPickerProps) {
  return (
    // chessground's piece images only apply to <piece> elements inside .cg-wrap.
    <div className="promotion cg-wrap" role="group" aria-label="Promote to">
      {Object.entries(pieces).map(([letter, role]) => (
        <button key={letter} type="button" aria-label={role} onClick={() => onPick(letter)}>
          {createElement('piece', { className: `${role} ${color}` })}
        </button>
      ))}
      <button type="button" onClick={onCancel}>
        Cancel
      </button>
    </div>
  );
}
