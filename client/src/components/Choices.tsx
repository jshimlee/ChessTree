interface ChoicesProps<T extends string> {
  label: string;
  options: readonly T[];
  selected: readonly T[];
  labelOf: (option: T) => string;
  onChange: (selected: T[]) => void;
  /** Lets the user turn every option off. */
  allowNone?: boolean;
}

/** Any number of options, but at least one unless `allowNone` is set. */
export function Choices<T extends string>({
  label,
  options,
  selected,
  labelOf,
  onChange,
  allowNone = false,
}: ChoicesProps<T>) {
  return (
    <div className="choices" role="group" aria-label={label}>
      <span className="muted">{label}</span>
      {options.map((option) => {
        const isSelected = selected.includes(option);
        const isLast = !allowNone && isSelected && selected.length === 1;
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
