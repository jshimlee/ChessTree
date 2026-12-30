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
      onSubmit={() => props.onSubmit(cleanName(name), side)}
      onClose={props.onClose}
    >
      {props.note && <p>{props.note}</p>}
      <NameField value={name} onChange={setName} />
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

interface RenameDialogProps {
  initialName: string;
  onSubmit: (name: string) => void;
  onClose: () => void;
}

export function RenameDialog({ initialName, onSubmit, onClose }: RenameDialogProps) {
  const [name, setName] = useState(initialName);
  return (
    <Dialog
      title="Rename repertoire"
      submitLabel="Rename"
      onSubmit={() => onSubmit(cleanName(name))}
      onClose={onClose}
    >
      <NameField value={name} onChange={setName} />
    </Dialog>
  );
}

const cleanName = (name: string) => name.trim() || 'Untitled';

function NameField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <label className="field">
      Name
      <input
        autoFocus
        value={value}
        placeholder="Untitled"
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}
