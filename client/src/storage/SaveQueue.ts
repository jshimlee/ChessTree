import type { RepertoireEntry, RepertoireStore } from './RepertoireStore.ts';

export type SaveStatus =
  | { state: 'saved' | 'saving' }
  /** Written for the user. */
  | { state: 'failed'; message: string };

/**
 * Writes changes one at a time, so an older version can never overwrite a newer
 * one. After a failure it keeps them, and tries again on `retry` or the next change.
 */
export class SaveQueue {
  readonly #store: RepertoireStore;
  readonly #onStatus: (status: SaveStatus) => void;
  /** The latest version of each changed repertoire, or `undefined` to remove it. */
  readonly #waiting = new Map<string, RepertoireEntry | undefined>();
  #running = false;

  constructor(store: RepertoireStore, onStatus: (status: SaveStatus) => void) {
    this.#store = store;
    this.#onStatus = onStatus;
  }

  save(entry: RepertoireEntry) {
    this.#waiting.set(entry.repertoire.id, entry);
    void this.retry();
  }

  remove(id: string) {
    this.#waiting.set(id, undefined);
    void this.retry();
  }

  async retry() {
    if (this.#running) return;
    this.#running = true;
    this.#onStatus({ state: 'saving' });
    try {
      while (this.#waiting.size > 0) {
        for (const [id, entry] of this.#waiting) {
          await (entry ? this.#store.save(entry) : this.#store.remove(id));
          // It may have changed again in the meantime.
          if (this.#waiting.get(id) === entry) this.#waiting.delete(id);
        }
      }
      this.#onStatus({ state: 'saved' });
    } catch (error) {
      this.#onStatus({
        state: 'failed',
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      this.#running = false;
    }
  }
}
