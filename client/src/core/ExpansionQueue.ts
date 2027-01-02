import type { ExplorerMove } from '../../../shared/api.ts';
import { findExpansion, type PlayedMove } from './expansion.ts';
import { addLine } from './repertoire.ts';
import type { MoveId, PositionKey, Repertoire, RepertoireMove } from './types.ts';

/** `options` say which games to count, as explorer query parameters. */
export type Explore = (
  position: PositionKey,
  options: string,
  signal: AbortSignal,
  onPause: (isPaused: boolean) => void,
) => Promise<readonly ExplorerMove[]>;

export interface ExpansionState {
  /** `none` means that no game leaves the repertoire. */
  status: 'idle' | 'searching' | 'ready' | 'none' | 'failed';
  /** The games this is about. Undefined when idle. */
  options?: string;
  /** Whether the next move found is added at once. Otherwise it is kept. */
  isWaiting: boolean;
  /** How many positions the current search has asked Lichess about. */
  lookedUp: number;
  isPaused: boolean;
  /** Why it failed. Written for the user. */
  message?: string;
}

export interface ExpansionListener {
  onChange: (state: ExpansionState) => void;
  /** Gets the repertoire with the move already added. */
  onExpand: (repertoire: Repertoire, move: RepertoireMove) => void;
}

interface Result {
  /** The moves of the repertoire that was searched, to notice edits. */
  moves: ReadonlyMap<MoveId, RepertoireMove>;
  /** The next move to add. Undefined when there is none, or the search failed. */
  found?: RepertoireMove;
  error?: string;
}

export const idleExpansion: ExpansionState = {
  status: 'idle',
  isWaiting: false,
  lookedUp: 0,
  isPaused: false,
};

/**
 * Adds the most likely opponent moves one at a time, and keeps the next one
 * ready. After the first request for a repertoire it searches again by itself
 * when the next move is used up, or when an edit may have changed which it is.
 */
export class ExpansionQueue {
  readonly #explore: Explore;
  /** Repertoires with a request so far, by ID. */
  readonly #entries = new Map<string, { options: string; result?: Result }>();
  /** What Lichess said, by `options`, so that nothing is asked twice. */
  readonly #known = new Map<string, Map<PositionKey, readonly PlayedMove[]>>();
  #listener: ExpansionListener | undefined;
  #repertoire: Repertoire | undefined;
  #search: AbortController | undefined;
  #isWaiting = false;
  #lookedUp = 0;
  #isPaused = false;

  constructor(explore: Explore) {
    this.#explore = explore;
  }

  listen(listener: ExpansionListener): () => void {
    this.#listener = listener;
    return () => {
      this.#listener = undefined;
    };
  }

  /** Call with the repertoire on screen, and again whenever it changes. */
  open(repertoire: Repertoire | undefined) {
    const previous = this.#repertoire;
    this.#repertoire = repertoire;
    if (previous?.id !== repertoire?.id) this.#isWaiting = false;
    else if (previous?.moves === repertoire?.moves) return;
    this.#refresh();
  }

  /** Adds the next move now if it is ready, and otherwise once it is found. */
  request(options: string) {
    if (!this.#repertoire) return;
    const { id } = this.#repertoire;
    const entry = this.#entries.get(id);
    this.#isWaiting = true;
    if (entry?.options === options) {
      if (entry.result?.found) return this.#expand(entry.result.found);
      if (this.#search) return this.#publish();
    }
    this.#entries.set(id, { options });
    this.#refresh();
  }

  /** Keeps searching, but only to have the next move ready. */
  stopWaiting() {
    this.#isWaiting = false;
    this.#publish();
  }

  /** Ends the search, and does not start another until the next request. */
  stop() {
    this.#isWaiting = false;
    if (this.#repertoire) this.#entries.delete(this.#repertoire.id);
    this.#refresh();
  }

  #expand(move: RepertoireMove) {
    const repertoire = addLine(this.#repertoire!, [move]);
    this.#repertoire = repertoire;
    this.#isWaiting = false;
    this.#listener?.onExpand(repertoire, move);
    this.#refresh();
  }

  /** Searches if there is no up-to-date result. */
  #refresh() {
    this.#search?.abort();
    this.#search = undefined;
    const repertoire = this.#repertoire;
    const entry = repertoire && this.#entries.get(repertoire.id);
    if (repertoire && entry) {
      if (entry.result?.moves !== repertoire.moves) {
        entry.result = undefined;
        void this.#run(repertoire, entry.options);
      }
    }
    this.#publish();
  }

  async #run(repertoire: Repertoire, options: string) {
    const search = new AbortController();
    const { signal } = search;
    this.#search = search;
    this.#lookedUp = 0;
    this.#isPaused = false;
    const { moves } = repertoire;
    const known = this.#known.get(options) ?? new Map<PositionKey, readonly PlayedMove[]>();
    this.#known.set(options, known);
    let result: Result;
    try {
      const found = await findExpansion(
        repertoire,
        async (position) => {
          const listed = await this.#explore(position, options, signal, (isPaused) => {
            if (signal.aborted) return;
            this.#isPaused = isPaused;
            this.#publish();
          });
          signal.throwIfAborted();
          return listed;
        },
        known,
        (lookedUp) => {
          this.#lookedUp = lookedUp;
          this.#publish();
        },
      );
      result = { moves, found };
    } catch (error) {
      result = { moves, error: (error as Error).message };
    }
    if (signal.aborted) return;
    this.#search = undefined;
    this.#entries.set(repertoire.id, { options, result });
    if (this.#isWaiting && result.found) return this.#expand(result.found);
    this.#isWaiting = false;
    this.#publish();
  }

  #publish() {
    const entry = this.#repertoire && this.#entries.get(this.#repertoire.id);
    const result = entry?.result;
    this.#listener?.onChange({
      status: !entry
        ? 'idle'
        : !result
          ? 'searching'
          : result.error !== undefined
            ? 'failed'
            : result.found
              ? 'ready'
              : 'none',
      options: entry?.options,
      isWaiting: this.#isWaiting,
      lookedUp: this.#lookedUp,
      isPaused: this.#isPaused,
      message: result?.error,
    });
  }
}
