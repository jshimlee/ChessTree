import type { Repertoire } from '../core/types.ts';
import type { RepertoireStore } from './RepertoireStore.ts';

/** Contents are lost on refresh; PGN export is how users keep their work. */
export class MemoryRepertoireStore implements RepertoireStore {
  readonly #repertoires = new Map<string, Repertoire>();

  async list() {
    return [...this.#repertoires.values()];
  }

  async get(id: string) {
    return this.#repertoires.get(id);
  }

  async save(repertoire: Repertoire) {
    this.#repertoires.set(repertoire.id, repertoire);
  }

  async remove(id: string) {
    this.#repertoires.delete(id);
  }
}
