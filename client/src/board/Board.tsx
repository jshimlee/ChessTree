import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { Config } from 'chessground/config';
import type { DrawShape } from 'chessground/draw';
import { useEffect, useRef } from 'react';
import 'chessground/assets/chessground.base.css';
import 'chessground/assets/chessground.brown.css';
import 'chessground/assets/chessground.cburnett.css';

interface BoardProps {
  config: Config;
  /** Separate from the config, because setting that erases what the user has drawn. */
  shapes: DrawShape[];
}

/** Thin React wrapper around chessground. Holds no chess rules. */
export function Board({ config, shapes }: BoardProps) {
  const element = useRef<HTMLDivElement>(null);
  const api = useRef<Api>(null);

  const initialConfig = useRef(config);

  useEffect(() => {
    // Without a position here, pieces would animate from the start on every mount.
    api.current = Chessground(element.current!, initialConfig.current);
    return () => api.current?.destroy();
  }, []);

  useEffect(() => {
    api.current?.set(config);
  }, [config]);

  useEffect(() => {
    api.current?.setAutoShapes(shapes);
  }, [shapes]);

  // chessground remembers where the board is and only notices scrolling and
  // resizing, so clicks would miss if content above the board changed height.
  const forgetBounds = () => api.current?.state.dom.bounds.clear();

  return (
    <div onMouseDownCapture={forgetBounds} onTouchStartCapture={forgetBounds}>
      <div ref={element} className="board" />
    </div>
  );
}
