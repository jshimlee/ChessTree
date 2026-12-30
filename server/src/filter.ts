import { databases, type ExplorerFilter, ratings, speeds } from '../../shared/api.ts';

export type FilterQuery = Partial<Record<keyof ExplorerFilter, string>>;

/** Keeps only known values, in a fixed order. A missing or empty list means all of them. */
export function parseFilter(query: FilterQuery): ExplorerFilter {
  return {
    database: databases.find((database) => database === query.database) ?? 'lichess',
    speeds: pick(speeds, query.speeds),
    ratings: pick(ratings, query.ratings),
  };
}

function pick<T extends string>(allowed: readonly T[], list = ''): T[] {
  const wanted = String(list).split(',');
  const picked = allowed.filter((value) => wanted.includes(value));
  return picked.length > 0 ? picked : [...allowed];
}

/** Distinguishes cached results. Filters that count the same games share a key. */
export function filterKey({ database, speeds, ratings }: ExplorerFilter): string {
  return database === 'masters' ? database : [database, speeds.join(), ratings.join()].join(':');
}
