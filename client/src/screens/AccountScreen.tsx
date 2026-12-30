import { type FormEvent, useState } from 'react';
import { type ChesscomSpeed, chesscomSpeeds, type ImportStatus } from '../../../shared/api.ts';
import { Choices } from '../components/Choices.tsx';
import { UsernameField } from '../components/UsernameField.tsx';
import { plural, speedLabels } from '../panels/format.ts';
import { useAccounts } from '../storage/useAccounts.ts';
import { useChesscomImport } from './useChesscomImport.ts';

export function AccountScreen() {
  const [accounts, setAccounts] = useAccounts();
  return (
    <div className="account-screen">
      <p>
        Add your own accounts to see your games under Player in the opening explorer. If you add
        both, their games are counted together.
      </p>
      <section aria-label="Lichess">
        <h2>Lichess</h2>
        <UsernameField
          site="Lichess"
          name={accounts.lichess}
          onChange={(lichess) => setAccounts({ ...accounts, lichess })}
        />
        <p className="muted">Lichess games are looked up as you need them, with nothing to import.</p>
      </section>
      <section aria-label="Chess.com">
        <h2>Chess.com</h2>
        <UsernameField
          site="Chess.com"
          name={accounts.chesscom}
          onChange={(chesscom) => setAccounts({ ...accounts, chesscom })}
        />
        {accounts.chesscom ? (
          <ChesscomImport key={accounts.chesscom} player={accounts.chesscom} />
        ) : (
          <p className="muted">Save your username to import your games.</p>
        )}
      </section>
    </div>
  );
}

function ChesscomImport({ player }: { player: string }) {
  const { status, error, start, cancel } = useChesscomImport(player);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [speeds, setSpeeds] = useState<ChesscomSpeed[]>([...chesscomSpeeds]);
  const latest = status?.import;
  const isActive = latest?.state === 'running' || latest?.state === 'waiting';

  function submit(event: FormEvent) {
    event.preventDefault();
    void start({ player, from, to, speeds });
  }

  return (
    <>
      {status && (
        <p>
          {status.games === 0 ? 'No games imported yet.' : `${plural(status.games, 'game')} imported.`}
        </p>
      )}
      <form className="import-form" onSubmit={submit}>
        <div className="dates">
          <label>
            <span className="muted">From (optional)</span>
            <input
              type="date"
              value={from}
              max={to || undefined}
              onChange={(event) => setFrom(event.target.value)}
            />
          </label>
          <label>
            <span className="muted">To (optional)</span>
            <input
              type="date"
              value={to}
              min={from || undefined}
              onChange={(event) => setTo(event.target.value)}
            />
          </label>
        </div>
        <Choices
          label="Time control"
          options={chesscomSpeeds}
          selected={speeds}
          labelOf={(speed) => speedLabels[speed]}
          onChange={setSpeeds}
        />
        <p className="notice">
          Importing may take a long time, because every game has to be downloaded and replayed. You
          can keep using ChessTree meanwhile, but leave its server running. A shorter date range is
          faster.
        </p>
        <div className="actions">
          <button type="submit" className="primary" disabled={!status || isActive}>
            Import Chess.com games
          </button>
          {isActive && (
            <button type="button" onClick={() => void cancel()}>
              Stop
            </button>
          )}
        </div>
      </form>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {latest && (isActive || latest.player.toLowerCase() === player.toLowerCase()) && (
        <Progress status={latest} />
      )}
      <p className="muted">
        Imports add to the games you already have, up to move 20 of each. Daily games, variants and
        games from custom positions are left out.
      </p>
    </>
  );
}

function Progress({ status }: { status: ImportStatus }) {
  const { monthsDone, monthsTotal } = status;
  const isActive = status.state === 'running' || status.state === 'waiting';
  return (
    <div className="import-progress">
      {isActive && (
        <progress
          aria-label="Import progress"
          max={monthsTotal || 1}
          // Without a value, the bar shows that the length is not known yet.
          value={monthsTotal ? monthsDone : undefined}
        />
      )}
      <p role="status">{describe(status)}</p>
    </div>
  );
}

function describe({ player, state, monthsDone, monthsTotal, gamesAdded, message }: ImportStatus) {
  const added = `${plural(gamesAdded, 'new game')} added`;
  switch (state) {
    case 'running':
      return monthsTotal
        ? `Importing ${player}: ${monthsDone} of ${plural(monthsTotal, 'month')}, ${added}.`
        : `Importing ${player}: finding games…`;
    case 'waiting':
      return `Chess.com asked us to slow down. Continuing within a minute. ${added} so far.`;
    case 'done':
      return `Import finished: ${added}.`;
    case 'cancelled':
      return `Import stopped: ${added}. Import again to continue.`;
    case 'failed':
      return `Import failed: ${added}. ${message} Import again to continue.`;
  }
}
