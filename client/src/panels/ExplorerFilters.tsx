import {
  type Database,
  databases,
  type ExplorerFilter,
  type Rating,
  ratings,
  speeds,
} from '../../../shared/api.ts';
import { Choices } from '../components/Choices.tsx';
import { speedLabels } from './format.ts';

const databaseLabels: Record<Database, string> = {
  lichess: 'Lichess',
  masters: 'Masters',
  player: 'Player',
};
const ratingLabel = (rating: Rating) =>
  rating === '0' ? 'Under 1000' : rating === ratings.at(-1) ? `${rating}+` : rating;

interface ExplorerFiltersProps {
  filter: ExplorerFilter;
  onChange: (filter: ExplorerFilter) => void;
}

export function ExplorerFilters({ filter, onChange }: ExplorerFiltersProps) {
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
