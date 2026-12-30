import {
  type Database,
  databases,
  type ExplorerFilter,
  type Rating,
  ratings,
  speeds,
} from '../../../shared/api.ts';

const databaseLabels: Record<Database, string> = { lichess: 'Lichess', masters: 'Masters' };
const speedLabels = { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapid', classical: 'Classical' };
const ratingLabel = (rating: Rating) =>
  rating === '0' ? 'Under 1000' : rating === ratings.at(-1) ? `${rating}+` : rating;

interface ExplorerFiltersProps {
  filter: ExplorerFilter;
  onChange: (filter: ExplorerFilter) => void;
}

export function ExplorerFilters({ filter, onChange }: ExplorerFiltersProps) {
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
      {filter.database === 'lichess' && (
        <details className="filters">
          <summary>
            {summarize(filter.speeds, speeds, 'speeds')}, {summarize(filter.ratings, ratings, 'ratings')}
          </summary>
          <Choices
            label="Time control"
            options={speeds}
            selected={filter.speeds}
            labelOf={(speed) => speedLabels[speed]}
            onChange={(next) => onChange({ ...filter, speeds: next })}
          />
          <Choices
            label="Average rating"
            options={ratings}
            selected={filter.ratings}
            labelOf={ratingLabel}
            onChange={(next) => onChange({ ...filter, ratings: next })}
          />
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

interface ChoicesProps<T extends string> {
  label: string;
  options: readonly T[];
  selected: readonly T[];
  labelOf: (option: T) => string;
  onChange: (selected: T[]) => void;
}

/** Any number of options, but at least one. */
function Choices<T extends string>({ label, options, selected, labelOf, onChange }: ChoicesProps<T>) {
  return (
    <div className="choices" role="group" aria-label={label}>
      <span className="muted">{label}</span>
      {options.map((option) => {
        const isSelected = selected.includes(option);
        const isLast = isSelected && selected.length === 1;
        return (
          <button
            key={option}
            type="button"
            aria-pressed={isSelected}
            aria-disabled={isLast}
            title={isLast ? 'At least one must stay on' : undefined}
            onClick={() => {
              if (isLast) return;
              onChange(options.filter((other) => selected.includes(other) !== (other === option)));
            }}
          >
            {labelOf(option)}
          </button>
        );
      })}
    </div>
  );
}
