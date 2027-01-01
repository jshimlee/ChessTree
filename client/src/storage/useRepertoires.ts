import { useCallback, useEffect, useState } from 'react';
import type { Repertoire } from '../core/types.ts';
import type { RepertoireEntry, RepertoireStore } from './RepertoireStore.ts';
import { SaveQueue, type SaveStatus } from './SaveQueue.ts';

export type LoadStatus = { state: 'loading' | 'ready' } | { state: 'failed'; message: string };

/** The repertoires, loaded once. Changes show at once and are saved in the background. */
export function useRepertoires(store: RepertoireStore) {
  const [entries, setEntries] = useState<readonly RepertoireEntry[]>([]);
  const [loadStatus, setLoadStatus] = useState<LoadStatus>({ state: 'loading' });
  const [saveStatus, setSaveStatus] = useState<SaveStatus>({ state: 'saved' });
  const [queue] = useState(() => new SaveQueue(store, setSaveStatus));
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    store.list().then(
      (loaded) => {
        if (cancelled) return;
        setEntries(loaded);
        setLoadStatus({ state: 'ready' });
      },
      (error: Error) => {
        if (!cancelled) setLoadStatus({ state: 'failed', message: error.message });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [store, attempt]);

  const reload = () => {
    setLoadStatus({ state: 'loading' });
    setAttempt((count) => count + 1);
  };

  const put = useCallback(
    (entry: RepertoireEntry) => {
      const isSame = ({ repertoire }: RepertoireEntry) => repertoire.id === entry.repertoire.id;
      setEntries((all) =>
        all.some(isSame) ? all.map((old) => (isSame(old) ? entry : old)) : [...all, entry],
      );
      queue.save(entry);
    },
    [queue],
  );

  /** A new or freshly imported repertoire has nothing to export yet. */
  const add = (repertoire: Repertoire) => put({ repertoire, exported: true });
  const markExported = add;

  const update = useCallback(
    (repertoire: Repertoire) => {
      // Edits that change nothing return the same object.
      if (entries.some((entry) => entry.repertoire === repertoire)) return;
      put({ repertoire, exported: false });
    },
    [entries, put],
  );

  const remove = (id: string) => {
    setEntries((all) => all.filter(({ repertoire }) => repertoire.id !== id));
    queue.remove(id);
  };

  const hasUnexportedChanges = (repertoire: Repertoire) =>
    entries.some((entry) => entry.repertoire === repertoire && !entry.exported);

  return {
    repertoires: entries.map((entry) => entry.repertoire),
    loadStatus,
    reload,
    saveStatus,
    retrySave: () => void queue.retry(),
    add,
    update,
    remove,
    markExported,
    hasUnexportedChanges,
  };
}
