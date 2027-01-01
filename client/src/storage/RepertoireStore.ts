import type { Repertoire } from '../core/types.ts';

export interface RepertoireEntry {
  readonly repertoire: Repertoire;
  /** Whether the latest version has been exported, or has nothing to export yet. */
  readonly exported: boolean;
}

/** The only way the app reads or writes repertoires. Failures have a message for the user. */
export interface RepertoireStore {
  list(): Promise<RepertoireEntry[]>;
  save(entry: RepertoireEntry): Promise<void>;
  remove(id: string): Promise<void>;
}
