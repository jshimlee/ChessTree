import { useCallback, useEffect, useRef, useState } from 'react';
import { Dialog } from './components/Dialog.tsx';
import { RenameDialog, RepertoireDialog } from './components/RepertoireDialog.tsx';
import { currentPosition, emptyLine, type Line, openPosition } from './core/line.ts';
import { layoutGraph, pathTo } from './core/graphLayout.ts';
import { exportPgn } from './core/pgnExport.ts';
import { importPgn, type PgnImport } from './core/pgnImport.ts';
import { createRepertoire } from './core/repertoire.ts';
import type { PositionKey, Repertoire, RepertoireMove, Side } from './core/types.ts';
import { downloadPgn } from './download.ts';
import { PanelStatus } from './panels/PanelStatus.tsx';
import { useExpansion } from './panels/useExpansion.ts';
import { AccountScreen } from './screens/AccountScreen.tsx';
import { BoardScreen } from './screens/BoardScreen.tsx';
import { GraphScreen } from './screens/GraphScreen.tsx';
import { TrainingScreen } from './screens/TrainingScreen.tsx';
import type { RepertoireStore } from './storage/RepertoireStore.ts';
import { useRepertoires } from './storage/useRepertoires.ts';

const screenNames = ['Board', 'Graph', 'Training', 'Account'] as const;
type ScreenName = (typeof screenNames)[number];

/** Remembers in this browser which repertoire was open. */
const CURRENT_KEY = 'currentRepertoire';

type OpenDialog =
  | { kind: 'new' | 'rename' | 'delete' }
  | { kind: 'importSide'; name: string; pgn: PgnImport };

export function App({ store }: { store: RepertoireStore }) {
  const {
    repertoires,
    loadStatus,
    reload,
    saveStatus,
    retrySave,
    add,
    update,
    remove,
    markExported,
    hasUnexportedChanges,
  } = useRepertoires(store);
  const [chosenId, setChosenId] = useState(() => localStorage.getItem(CURRENT_KEY));
  const [lines, setLines] = useState<Record<string, Line>>({});
  const [screen, setScreen] = useState<ScreenName>('Board');
  const [dialog, setDialog] = useState<OpenDialog>();
  const [message, setMessage] = useState<string>();
  const fileInput = useRef<HTMLInputElement>(null);

  const current =
    repertoires.find((repertoire) => repertoire.id === chosenId) ?? repertoires[0];
  const currentId = current?.id;
  const line = (currentId && lines[currentId]) || emptyLine;
  const isSaved = saveStatus.state === 'saved';

  useEffect(() => {
    if (isSaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isSaved]);

  function choose(id: string) {
    setChosenId(id);
    localStorage.setItem(CURRENT_KEY, id);
  }

  const setCurrentLine = useCallback(
    (line: Line) => {
      if (currentId) setLines((all) => ({ ...all, [currentId]: line }));
    },
    [currentId],
  );

  const openFromGraph = useCallback(
    (key: PositionKey, path: RepertoireMove[]) => {
      setCurrentLine(openPosition(line, key, path));
      setScreen('Board');
    },
    [line, setCurrentLine],
  );

  const expansion = useExpansion(current, (expanded, move) => {
    update(expanded);
    openFromGraph(move.to, pathTo(layoutGraph(expanded), move.to));
  });

  function open(repertoire: Repertoire) {
    setDialog(undefined);
    add(repertoire);
    choose(repertoire.id);
    setScreen('Board');
  }

  function finishImport(name: string, side: Side, pgn: PgnImport) {
    open(createRepertoire(name, side, pgn.graph));
    const notes = [`Imported "${name}" with ${pgn.graph.moves.size} moves.`];
    if (pgn.skippedGames) {
      notes.push(`Skipped ${pgn.skippedGames} game(s) that start from a custom position.`);
    }
    if (pgn.truncatedLines) notes.push(`Cut ${pgn.truncatedLines} line(s) short at a null move.`);
    setMessage(notes.join(' '));
  }

  async function importFile(file: File) {
    setMessage(undefined);
    try {
      const pgn = importPgn(await file.text());
      const name = pgn.name ?? file.name.replace(/\.pgn$/i, '');
      if (pgn.side) finishImport(name, pgn.side, pgn);
      else setDialog({ kind: 'importSide', name, pgn });
    } catch (error) {
      setMessage(`Could not import ${file.name}. ${error instanceof Error ? error.message : ''}`);
    }
  }

  function rename(repertoire: Repertoire, name: string) {
    setDialog(undefined);
    if (name !== repertoire.name) update({ ...repertoire, name });
  }

  function deleteRepertoire({ id }: Repertoire) {
    const index = repertoires.findIndex((repertoire) => repertoire.id === id);
    setDialog(undefined);
    const next = repertoires[index + 1] ?? repertoires[index - 1];
    if (next) choose(next.id);
    remove(id);
  }

  function exportCurrent(repertoire: Repertoire) {
    downloadPgn(repertoire.name, exportPgn(repertoire));
    markExported(repertoire);
  }

  return (
    <>
      <header>
        <h1>ChessTree</h1>
        <nav>
          {screenNames
            .filter((name) => current || name === 'Account')
            .map((name) => (
              <button
                key={name}
                type="button"
                aria-current={name === screen ? 'page' : undefined}
                onClick={() => setScreen(name)}
              >
                {name}
              </button>
            ))}
        </nav>
        <div className="repertoire-bar">
          {current && (
            <>
              {/* Always takes up space, so the header does not wrap when it appears. */}
              <span
                className="muted"
                style={{ visibility: hasUnexportedChanges(current) ? 'visible' : 'hidden' }}
              >
                Unexported changes
              </span>
              <select
                aria-label="Repertoire"
                value={current.id}
                onChange={(event) => choose(event.target.value)}
              >
                {repertoires.map((repertoire) => (
                  <option key={repertoire.id} value={repertoire.id}>
                    {repertoire.name} ({repertoire.side === 'white' ? 'White' : 'Black'})
                  </option>
                ))}
              </select>
            </>
          )}
          {loadStatus.state === 'ready' && (
            <>
              <button type="button" onClick={() => setDialog({ kind: 'new' })}>
                New
              </button>
              <button type="button" onClick={() => fileInput.current?.click()}>
                Import
              </button>
            </>
          )}
          {current && (
            <>
              <button type="button" onClick={() => exportCurrent(current)}>
                Export
              </button>
              <button type="button" onClick={() => setDialog({ kind: 'rename' })}>
                Rename
              </button>
              <button type="button" className="danger" onClick={() => setDialog({ kind: 'delete' })}>
                Delete
              </button>
            </>
          )}
          <input
            ref={fileInput}
            type="file"
            accept=".pgn"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              // Cleared so choosing the same file again still fires a change.
              event.target.value = '';
              if (file) void importFile(file);
            }}
          />
        </div>
      </header>

      {saveStatus.state === 'failed' && (
        <div className="message" role="alert">
          Your latest changes are not saved yet. {saveStatus.message}
          <button type="button" onClick={retrySave}>
            Try again
          </button>
        </div>
      )}
      {message && (
        <div className="message" role="status">
          {message}
          <button type="button" onClick={() => setMessage(undefined)}>
            Dismiss
          </button>
        </div>
      )}

      <main>
        {screen === 'Account' && <AccountScreen />}
        {!current && screen !== 'Account' && (
          <div>
            {loadStatus.state === 'loading' && <PanelStatus message="Loading your repertoires…" />}
            {loadStatus.state === 'failed' && (
              <PanelStatus message={loadStatus.message} onRetry={reload} />
            )}
            {loadStatus.state === 'ready' && (
              <p>Create a repertoire or import a PGN file to begin.</p>
            )}
          </div>
        )}
        {current && screen === 'Board' && (
          <BoardScreen
            key={current.id}
            repertoire={current}
            line={line}
            onLineChange={setCurrentLine}
            onRepertoireChange={update}
          />
        )}
        {current && screen === 'Graph' && (
          <GraphScreen
            key={current.id}
            repertoire={current}
            currentPosition={currentPosition(line)}
            onOpen={openFromGraph}
            expansion={expansion}
          />
        )}
        {current && screen === 'Training' && (
          <TrainingScreen
            key={current.id}
            repertoire={current}
            onOpenOnBoard={(path) => {
              setCurrentLine({ moves: path, cursor: path.length });
              setScreen('Board');
            }}
          />
        )}
      </main>

      {dialog?.kind === 'new' && (
        <RepertoireDialog
          title="New repertoire"
          submitLabel="Create"
          initialName=""
          onSubmit={(name, side) => open(createRepertoire(name, side))}
          onClose={() => setDialog(undefined)}
        />
      )}
      {dialog?.kind === 'rename' && current && (
        <RenameDialog
          initialName={current.name}
          onSubmit={(name) => rename(current, name)}
          onClose={() => setDialog(undefined)}
        />
      )}
      {dialog?.kind === 'delete' && current && (
        <Dialog
          title="Delete repertoire?"
          submitLabel="Delete"
          onSubmit={() => deleteRepertoire(current)}
          onClose={() => setDialog(undefined)}
        >
          <p>
            This deletes "{current.name}" and cannot be undone.
            {hasUnexportedChanges(current) && ' It has changes you have not exported.'}
          </p>
        </Dialog>
      )}
      {dialog?.kind === 'importSide' && (
        <RepertoireDialog
          title="Import repertoire"
          submitLabel="Import"
          initialName={dialog.name}
          note="The file does not say which side you play."
          onSubmit={(name, side) => finishImport(name, side, dialog.pgn)}
          onClose={() => setDialog(undefined)}
        />
      )}
    </>
  );
}
