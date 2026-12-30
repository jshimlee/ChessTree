import { useState } from 'react';
import type { Side } from '../core/types.ts';
import { Dialog } from './Dialog.tsx';

interface RepertoireDialogProps {
  title: string;
  submitLabel: string;
  initialName: string;
  note?: string;
  onSubmit: (name: string, side: Side) => void;
  onClose: () => void;
}

export function RepertoireDialog(props: RepertoireDialogProps) {
  const [name, setName] = useState(props.initialName);
  const [side, setSide] = useState<Side>('white');

  return (
    <Dialog
      title={props.title}
      submitLabel={props.submitLabel}
      onSubmit={() => props.onSubmit(name.trim() || 'Untitled', side)}
      onClose={props.onClose}
    >
      {props.note && <p>{props.note}</p>}
      <label className="field">
        Name
        <input
          autoFocus
          value={name}
          placeholder="Untitled"
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <fieldset>
        <legend>I play</legend>
        {(['white', 'black'] as const).map((option) => (
          <label key={option}>
            <input
              type="radio"
              name="side"
              checked={side === option}
              onChange={() => setSide(option)}
            />
            {option === 'white' ? 'White' : 'Black'}
          </label>
        ))}
      </fieldset>
    </Dialog>
  );
}
