import type { Repertoire } from '../core/types.ts';

/**
 * The only way the app reads or writes repertoires. Async so a database-backed
 * implementation can replace the in-memory one without changing callers.
 */
export interface RepertoireStore {
  list(): Promise<Repertoire[]>;
  get(id: string): Promise<Repertoire | undefined>;
  save(repertoire: Repertoire): Promise<void>;
  remove(id: string): Promise<void>;
}
