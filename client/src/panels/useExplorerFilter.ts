import { useState } from 'react';
import { databases, type ExplorerFilter, ratings, speeds } from '../../../shared/api.ts';

const STORAGE_KEY = 'explorer-filter';

/** Remembers the filter in this browser. */
export function useExplorerFilter() {
  const [filter, setFilter] = useState(load);

  function change(next: ExplorerFilter) {
    setFilter(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }
  return [filter, change] as const;
}

function load(): ExplorerFilter {
  const everything: ExplorerFilter = {
    database: databases[0],
    speeds: [...speeds],
    ratings: [...ratings],
  };
  try {
    const saved: Partial<ExplorerFilter> = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    // Checked against today's options, in case they change between versions.
    const known = {
      database: databases.find((database) => database === saved.database) ?? everything.database,
      speeds: speeds.filter((speed) => saved.speeds?.includes(speed)),
      ratings: ratings.filter((rating) => saved.ratings?.includes(rating)),
    };
    return {
      database: known.database,
      speeds: known.speeds.length > 0 ? known.speeds : everything.speeds,
      ratings: known.ratings.length > 0 ? known.ratings : everything.ratings,
    };
  } catch {
    return everything;
  }
}
