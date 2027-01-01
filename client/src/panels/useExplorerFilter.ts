import { useState } from 'react';
import { databases, type ExplorerFilter, ratings, speeds } from '../../../shared/api.ts';
import { type Site, sites } from '../storage/useAccounts.ts';

const STORAGE_KEY = 'explorer-filter';

/** What the user chose. The server gets only the usernames on the chosen sites. */
export interface PanelFilter extends ExplorerFilter {
  /** Where to count the player's games, when there are accounts on both. */
  sites: Site[];
}

/** Remembers the filter in this browser. */
export function useExplorerFilter() {
  const [filter, setFilter] = useState(load);

  function change(next: PanelFilter) {
    setFilter(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }
  return [filter, change] as const;
}

function load(): PanelFilter {
  const everything: PanelFilter = {
    database: databases[0],
    speeds: [...speeds],
    ratings: [...ratings],
    sites: [...sites],
  };
  try {
    const saved: Partial<PanelFilter> = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    // Checked against today's options, in case they change between versions.
    const known = {
      database: databases.find((database) => database === saved.database) ?? everything.database,
      speeds: speeds.filter((speed) => saved.speeds?.includes(speed)),
      ratings: ratings.filter((rating) => saved.ratings?.includes(rating)),
      sites: sites.filter((site) => saved.sites?.includes(site)),
    };
    return {
      database: known.database,
      speeds: known.speeds.length > 0 ? known.speeds : everything.speeds,
      ratings: known.ratings.length > 0 ? known.ratings : everything.ratings,
      sites: known.sites.length > 0 ? known.sites : everything.sites,
    };
  } catch {
    return everything;
  }
}
