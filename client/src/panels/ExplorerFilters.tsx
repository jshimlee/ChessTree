import {
  type Database,
  databases,
  type Rating,
  ratings,
  speeds,
} from '../../../shared/api.ts';
import { Choices } from '../components/Choices.tsx';
import { type Site, sites } from '../storage/useAccounts.ts';
import { speedLabels } from './format.ts';
import type { PanelFilter } from './useExplorerFilter.ts';

const databaseLabels: Record<Database, string> = {
  lichess: 'Lichess',
  masters: 'Masters',
  player: 'Player',
};
const siteLabels: Record<Site, string> = { lichess: 'Lichess', chesscom: 'Chess.com' };
const ratingLabel = (rating: Rating) =>
  rating === '0' ? 'Under 1000' : rating === ratings.at(-1) ? `${rating}+` : rating;

interface ExplorerFiltersProps {
  filter: PanelFilter;
  onChange: (filter: PanelFilter) => void;
  /** Whether the user has accounts on both sites to choose from. */
  canChooseSites: boolean;
}

export function ExplorerFilters({ filter, onChange, canChooseSites }: ExplorerFiltersProps) {
  const isPlayer = filter.database === 'player';
  return (
    <>
      <div className="choices" role="group" aria-label="Database">
        {databases.map((database) => (
          <button
            key={database}
            type="button"
            aria-pressed={filter.database === database}
            onClick={() => onChange({ ...filter, database })}
          >
            {databaseLabels[database]}
          </button>
        ))}
      </div>
      {isPlayer && canChooseSites && (
        <Choices
          label="Games from"
          options={sites}
          selected={filter.sites}
          labelOf={(site) => siteLabels[site]}
          onChange={(next) => onChange({ ...filter, sites: next })}
        />
      )}
      {filter.database !== 'masters' && (
        <details className="filters">
          <summary>
            {summarize(filter.speeds, speeds, 'speeds')}
            {!isPlayer && `, ${summarize(filter.ratings, ratings, 'ratings')}`}
          </summary>
          <Choices
            label="Time control"
            options={speeds}
            selected={filter.speeds}
            labelOf={(speed) => speedLabels[speed]}
            onChange={(next) => onChange({ ...filter, speeds: next })}
          />
          {!isPlayer && (
            <Choices
              label="Average rating"
              options={ratings}
              selected={filter.ratings}
              labelOf={ratingLabel}
              onChange={(next) => onChange({ ...filter, ratings: next })}
            />
          )}
        </details>
      )}
    </>
  );
}

function summarize(selected: readonly string[], options: readonly string[], noun: string) {
  return selected.length === options.length
    ? `All ${noun}`
    : `${selected.length} of ${options.length} ${noun}`;
}
