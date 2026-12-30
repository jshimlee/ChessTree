import { useCallback, useEffect, useState } from 'react';
import type { Repertoire } from '../core/types.ts';
import type { RepertoireStore } from './RepertoireStore.ts';

/** React view of the store, plus which repertoires differ from their last export. */
export function useRepertoires(store: RepertoireStore) {
  const [repertoires, setRepertoires] = useState<Repertoire[]>([]);
  const [exported, setExported] = useState<ReadonlyMap<string, Repertoire>>(new Map());

  const refresh = useCallback(async () => setRepertoires(await store.list()), [store]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const update = useCallback(
    async (repertoire: Repertoire) => {
      await store.save(repertoire);
      await refresh();
    },
    [store, refresh],
  );

  const markExported = useCallback((repertoire: Repertoire) => {
    setExported((current) => new Map(current).set(repertoire.id, repertoire));
  }, []);

  /** A new or freshly imported repertoire has nothing to export yet. */
  const add = useCallback(
    async (repertoire: Repertoire) => {
      markExported(repertoire);
      await update(repertoire);
    },
    [markExported, update],
  );

  const remove = useCallback(
    async (id: string) => {
      await store.remove(id);
      await refresh();
    },
    [store, refresh],
  );

  const hasUnexportedChanges = (repertoire: Repertoire) =>
    exported.get(repertoire.id) !== repertoire;

  return { repertoires, add, update, remove, markExported, hasUnexportedChanges };
}
