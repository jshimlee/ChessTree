import { useState } from 'react';

const STORAGE_KEY = 'accounts';

/** The user's own usernames. Empty when not entered. */
export interface Accounts {
  lichess: string;
  chesscom: string;
}

/** Remembers the usernames in this browser. Nothing checks yet that they are the user's own. */
export function useAccounts() {
  const [accounts, setAccounts] = useState(load);

  function change(next: Accounts) {
    setAccounts(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }
  return [accounts, change] as const;
}

function load(): Accounts {
  try {
    const saved: Partial<Accounts> = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    const text = (value: unknown) => (typeof value === 'string' ? value : '');
    return { lichess: text(saved.lichess), chesscom: text(saved.chesscom) };
  } catch {
    return { lichess: '', chesscom: '' };
  }
}
