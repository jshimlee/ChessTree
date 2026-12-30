# ChessTree

A locally hosted web app for building, visualizing and drilling chess opening repertoires.

## Run

Requires Node 24 or later.

```sh
npm install
npm run dev
```

Open http://localhost:5173. The API runs on port 3001 and Vite proxies `/api` to it.

### Lichess token

The opening explorer needs a free Lichess token. Everything else works without one.

1. Sign in to Lichess and open https://lichess.org/account/oauth/token, then choose to generate a new token.
2. Enter any description, leave every permission switched off, and create the token.
3. Copy `.env.example` to `.env` and paste the token after `LICHESS_TOKEN=`.
4. Restart `npm run dev`.

Choose between Lichess and master games above the results. Lichess games can be filtered by time control and average rating, and the browser remembers your choice.

The token stays on the server and git ignores `.env`.

### Engine

For each position the server uses its cache first, then the Lichess cloud, then a bundled WebAssembly build of Stockfish that needs no setup. For a faster engine, set `STOCKFISH_PATH` in `.env` to a native Stockfish.

Results are cached in `server/data/cache.sqlite`. Stop the server and delete the file to start over.

## Check

```sh
npm test
npm run typecheck
npm run build
```

## Layout

- `client/src/core`: chess and repertoire logic, with no React or storage
- `client/src/components`: shared dialogs
- `client/src/storage`: the `RepertoireStore` interface and its in-memory implementation
- `client/src/board`: the playable board, built on chessground
- `client/src/panels`: engine and explorer panels
- `client/src/screens`: Board, Graph and Training screens
- `server/src`: API server, which holds the Lichess token, runs Stockfish and caches results
- `shared`: types for what the server sends

## PGN files

Export writes each move once. When lines transpose, the continuation appears under only one of them, and importing merges them again. Importing a file with several games merges them into one repertoire. Comments and annotations are not kept.

Repertoires live in memory only, so export before you refresh or close the page.

## Graph

Each circle is a position, named after the move that reaches it on its main path, and each ring is one half-move further from the start. White's moves are white and Black's are dark. Click a circle to open its position on the board.

When lines transpose, the other ways into a position are drawn as edges labeled with their move. One that would cross another edge, sweep too far around, or not lead exactly one ring outward appears as a numbered badge on both of its positions instead. Hover a badge to highlight the other end, or click it to go there.

`examples/` has two repertoires to import: one with many transpositions and one with a loop.

## Training

Each drill follows a random line from the start to a random end of the repertoire. The app plays the opponent's moves and you play yours from memory. Another move from your repertoire counts as correct, but the board then points out the move this line needs.

## Milestones

1. Move tree and board (done)
2. Graph (done)
3. Explorer and engine (done)
4. Training (done)

## License

GPL-3.0-or-later. See `LICENSE`.
