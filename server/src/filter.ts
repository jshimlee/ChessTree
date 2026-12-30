import { databases, type ExplorerQuery, ratings, speeds, USERNAME } from '../../shared/api.ts';

export type FilterQuery = Partial<Record<keyof ExplorerQuery, string>>;

const username = new RegExp(`^${USERNAME}$`);

/**
 * Keeps only known values, in a fixed order. A missing or empty list means all
 * of them, and an impossible username becomes empty.
 */
export function parseFilter(query: FilterQuery): ExplorerQuery {
  return {
    database: databases.find((database) => database === query.database) ?? 'lichess',
    speeds: pick(speeds, query.speeds),
    ratings: pick(ratings, query.ratings),
    lichessPlayer: pickUsername(query.lichessPlayer),
    chesscomPlayer: pickUsername(query.chesscomPlayer),
    side: query.side === 'black' ? 'black' : 'white',
  };
}

const pickUsername = (name = '') => (username.test(name) ? String(name) : '');

function pick<T extends string>(allowed: readonly T[], list = ''): T[] {
  const wanted = String(list).split(',');
  const picked = allowed.filter((value) => wanted.includes(value));
  return picked.length > 0 ? picked : [...allowed];
}

/** Distinguishes cached Lichess results. Filters that count the same games share a key. */
export function filterKey(query: ExplorerQuery): string {
  const { database, speeds, ratings, lichessPlayer, side } = query;
  switch (database) {
    case 'masters':
      return database;
    case 'lichess':
      return [database, speeds.join(), ratings.join()].join(':');
    case 'player':
      // Lichess ignores case in usernames.
      return [database, lichessPlayer.toLowerCase(), side, speeds.join()].join(':');
  }
}
