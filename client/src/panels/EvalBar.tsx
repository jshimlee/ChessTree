import { Chess } from 'chess.js';
import { useMemo, useState } from 'react';
import type { EngineResult } from '../../../shared/api.ts';
import { keyToFen, turnOf } from '../core/position.ts';
import type { PositionKey, Side } from '../core/types.ts';
import { favorsWhite, formatScore, shortScore, whiteShare } from './format.ts';
import type { PositionData } from './usePositionData.ts';

interface EvalBarProps {
  position: PositionKey;
  result: PositionData<EngineResult>;
  /** The side at the bottom. */
  orientation: Side;
}

interface Reading {
  /** How much of the bar is white, in percent. */
  share: number;
  /** The side whose end has the text. */
  leader: Side;
  text: string;
  /** For screen readers. */
  label: string;
}

/** Shows who is better as a bar beside the board. */
export function EvalBar({ position, result, orientation }: EvalBarProps) {
  const ending = useMemo(() => readEnding(position), [position]);
  const reading = ending ?? readScore(result);

  // The bar stays where it was during analysis, without the old number.
  const [share, setShare] = useState(50);
  const nextShare = reading?.share ?? (result.status === 'failed' ? 50 : share);
  if (nextShare !== share) setShare(nextShare);

  return (
    <div
      className={`eval-bar ${orientation}`}
      role="img"
      aria-label={reading?.label ?? 'No evaluation'}
      title={reading?.label}
    >
      <div className="eval-white" style={{ height: `${nextShare}%` }} />
      {reading && <span className={reading.leader}>{reading.text}</span>}
    </div>
  );
}

function readScore(result: PositionData<EngineResult>): Reading | undefined {
  const score = result.status === 'ready' ? result.data.lines[0]?.score : undefined;
  return (
    score && {
      share: whiteShare(score),
      leader: favorsWhite(score) ? 'white' : 'black',
      text: shortScore(score),
      label: `Evaluation ${formatScore(score)}`,
    }
  );
}

/** The engine does not analyze finished games. */
function readEnding(position: PositionKey): Reading | undefined {
  const chess = new Chess(keyToFen(position));
  if (!chess.isGameOver()) return undefined;
  if (!chess.isCheckmate()) return { share: 50, leader: 'white', text: '½', label: 'Draw' };
  return turnOf(position) === 'black'
    ? { share: 100, leader: 'white', text: '1-0', label: 'White won' }
    : { share: 0, leader: 'black', text: '0-1', label: 'Black won' };
}
