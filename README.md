# ChessTree

A locally hosted web app for building, visualizing and drilling chess opening repertoires.

## Run

Requires Node 24 or later.

```sh
npm install
npm run dev
```

Open http://localhost:5173. The API runs on port 3001 and Vite proxies `/api` to it.

To set a Lichess token or change the API port, copy `.env.example` to `.env`. Neither is needed yet.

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
- `client/src/screens`: Board, Graph and Training screens
- `server/src`: API server, which holds the Lichess token

## PGN files

Export writes each move once. When lines transpose, the continuation appears under only one of them, and importing merges them again. Importing a file with several games merges them into one repertoire. Comments and annotations are not kept.

Repertoires live in memory only, so export before you refresh or close the page.

## Milestones

1. Move tree and board (done)
2. Graph
3. Explorer and engine
4. Training

## License

GPL-3.0-or-later. See `LICENSE`.
