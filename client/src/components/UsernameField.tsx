import { type FormEvent, useState } from 'react';
import { USERNAME } from '../../../shared/api.ts';

interface UsernameFieldProps {
  site: string;
  /** Empty until the user enters one. */
  name: string;
  onChange: (name: string) => void;
}

/** Shows a saved username, or a form to enter it. */
export function UsernameField({ site, name, onChange }: UsernameFieldProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState('');

  if (name && !isEditing) {
    return (
      <div className="username">
        <strong>{name}</strong>
        <button
          type="button"
          aria-label={`Change ${site} username`}
          onClick={() => {
            setDraft(name);
            setIsEditing(true);
          }}
        >
          Change
        </button>
        <button
          type="button"
          aria-label={`Remove ${site} username`}
          onClick={() => {
            setDraft('');
            onChange('');
          }}
        >
          Remove
        </button>
      </div>
    );
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    onChange(draft.trim());
    setIsEditing(false);
  }

  return (
    <form className="username" onSubmit={submit}>
      <label>
        <span className="muted">Your {site} username</span>
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          required
          pattern={`\\s*${USERNAME}\\s*`}
          title="2 to 30 letters, digits, hyphens or underscores"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
        />
      </label>
      <button type="submit">Save</button>
      {name && (
        <button type="button" onClick={() => setIsEditing(false)}>
          Cancel
        </button>
      )}
    </form>
  );
}
