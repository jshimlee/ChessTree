import { useState } from 'react';
import { type ArrowKind, arrowKinds } from './arrows.ts';

const STORAGE_KEY = 'arrows';

/** Remembers in this browser which arrows to show. */
export function useShownArrows() {
  const [shown, setShown] = useState(load);

  function change(next: ArrowKind[]) {
    setShown(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }
  return [shown, change] as const;
}

function load(): ArrowKind[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (Array.isArray(saved)) return arrowKinds.filter((kind) => saved.includes(kind));
  } catch {
    // Fall through to the default.
  }
  return [...arrowKinds];
}
