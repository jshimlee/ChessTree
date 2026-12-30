import { useCallback, useEffect, useRef, useState } from 'react';
import { RepertoireDialog } from './components/RepertoireDialog.tsx';
import { emptyLine, type Line } from './core/line.ts';
import { exportPgn } from './core/pgnExport.ts';
import { importPgn, type PgnImport } from './core/pgnImport.ts';
import { createRepertoire } from './core/repertoire.ts';
import type { Repertoire, Side } from './core/types.ts';
import { downloadPgn } from './download.ts';
import { BoardScreen } from './screens/BoardScreen.tsx';
import { GraphScreen } from './screens/GraphScreen.tsx';
import { TrainingScreen } from './screens/TrainingScreen.tsx';
import type { RepertoireStore } from './storage/RepertoireStore.ts';
import { useRepertoires } from './storage/useRepertoires.ts';

const screenNames = ['Board', 'Graph', 'Training'] as const;
type ScreenName = (typeof screenNames)[number];

type OpenDialog = { kind: 'new' } | { kind: 'importSide'; name: string; pgn: PgnImport };

export function App({ store }: { store: RepertoireStore }) {
  const { repertoires, add, update, markExported, hasUnexportedChanges } = useRepertoires(store);
  const [currentId, setCurrentId] = useState<string>();
  const [lines, setLines] = useState<Record<string, Line>>({});
  const [screen, setScreen] = useState<ScreenName>('Board');
  const [dialog, setDialog] = useState<OpenDialog>();
  const [message, setMessage] = useState<string>();
  const fileInput = useRef<HTMLInputElement>(null);

  const current = repertoires.find((repertoire) => repertoire.id === currentId);
  const anyUnexported = repertoires.some(hasUnexportedChanges);

  useEffect(() => {
    if (!anyUnexported) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [anyUnexported]);

  const setCurrentLine = useCallback(
    (line: Line) => {
      if (currentId) setLines((all) => ({ ...all, [currentId]: line }));
    },
    [currentId],
  );

  async function open(repertoire: Repertoire) {
    setDialog(undefined);
    await add(repertoire);
    setCurrentId(repertoire.id);
    setScreen('Board');
  }

  async function finishImport(name: string, side: Side, pgn: PgnImport) {
    await open(createRepertoire(name, side, pgn.graph));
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
      if (pgn.side) await finishImport(name, pgn.side, pgn);
      else setDialog({ kind: 'importSide', name, pgn });
    } catch (error) {
      setMessage(`Could not import ${file.name}. ${error instanceof Error ? error.message : ''}`);
    }
  }

  function exportCurrent(repertoire: Repertoire) {
    downloadPgn(repertoire.name, exportPgn(repertoire));
    markExported(repertoire);
  }

  return (
    <>
      <header>
        <h1>ChessTree</h1>
        {current && (
          <nav>
            {screenNames.map((name) => (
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
        )}
        <div className="repertoire-bar">
          {current && (
            <>
              {hasUnexportedChanges(current) && <span className="muted">Unexported changes</span>}
              <select
                aria-label="Repertoire"
                value={current.id}
                onChange={(event) => setCurrentId(event.target.value)}
              >
                {repertoires.map((repertoire) => (
                  <option key={repertoire.id} value={repertoire.id}>
                    {repertoire.name} ({repertoire.side === 'white' ? 'White' : 'Black'})
                  </option>
                ))}
              </select>
            </>
          )}
          <button type="button" onClick={() => setDialog({ kind: 'new' })}>
            New
          </button>
          <button type="button" onClick={() => fileInput.current?.click()}>
            Import
          </button>
          {current && (
            <button type="button" onClick={() => exportCurrent(current)}>
              Export
            </button>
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

      {message && (
        <div className="message" role="status">
          {message}
          <button type="button" onClick={() => setMessage(undefined)}>
            Dismiss
          </button>
        </div>
      )}

      <main>
        {!current && <p>Create a repertoire or import a PGN file to begin.</p>}
        {current && screen === 'Board' && (
          <BoardScreen
            key={current.id}
            repertoire={current}
            line={lines[current.id] ?? emptyLine}
            onLineChange={setCurrentLine}
            onRepertoireChange={update}
          />
        )}
        {current && screen === 'Graph' && <GraphScreen />}
        {current && screen === 'Training' && <TrainingScreen />}
      </main>

      {dialog?.kind === 'new' && (
        <RepertoireDialog
          title="New repertoire"
          submitLabel="Create"
          initialName=""
          onSubmit={(name, side) => void open(createRepertoire(name, side))}
          onClose={() => setDialog(undefined)}
        />
      )}
      {dialog?.kind === 'importSide' && (
        <RepertoireDialog
          title="Import repertoire"
          submitLabel="Import"
          initialName={dialog.name}
          note="The file does not say which side you play."
          onSubmit={(name, side) => void finishImport(name, side, dialog.pgn)}
          onClose={() => setDialog(undefined)}
        />
      )}
    </>
  );
}
