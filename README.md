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

The opening explorer needs a free Lichess token, except for imported Chess.com games. Everything else works without one, but the engine then uses local Stockfish more often, because Lichess limits cloud evaluations per network instead of per account.

1. Sign in to Lichess and open https://lichess.org/account/oauth/token, then choose to generate a new token.
2. Enter any description, leave every permission switched off, and create the token.
3. Copy `.env.example` to `.env` and paste the token after `LICHESS_TOKEN=`.
4. Restart `npm run dev`.

Choose between Lichess and master games above the results. Lichess games can be filtered by time control and average rating, and the browser remembers your choice.

**Player** shows your own games, counting only those you played as your repertoire's side. Add your usernames on the Account screen first. With both accounts, **Games from** chooses whether to count Lichess, Chess.com or both.

The token stays on the server and git ignores `.env`.

### Your accounts

Enter your Lichess and Chess.com usernames on the Account screen. The browser remembers them. There is no sign-in yet, so nothing checks that the accounts are yours. With both, their games are counted together.

- **Lichess** needs no import. The first time, Lichess takes a while to collect your games, and the numbers grow until it is done. Results are kept for an hour.
- **Chess.com** games must be imported, which may take a long time. You can limit the import to a date range (in UTC) and to certain time controls. It runs on the server, newest month first, and each import adds to the games you have. Months already imported in full are skipped, so import again to get new games or to continue after stopping. The first 20 moves of each game are kept. Daily games, variants and games from custom positions are left out.

Imported games are in `server/data/games.sqlite`. Stop the server and delete the file to remove them.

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
- `client/src/components`: shared dialogs and form controls
- `client/src/storage`: the `RepertoireStore` interface and its server-backed implementation
- `client/src/board`: the playable board, built on chessground
- `client/src/panels`: engine and explorer panels
- `client/src/screens`: Board, Graph, Training and Account screens
- `server/src`: API server, which holds the Lichess token, runs Stockfish, imports Chess.com games, caches results and stores repertoires
- `shared`: types for what the server sends

## PGN files

Export writes each move once. When lines transpose, the continuation appears under only one of them, and importing merges them again. Importing a file with several games merges them into one repertoire. Comments and annotations are not kept.

## Saving

Every change to a repertoire is saved at once on the server, in `server/data/repertoires.sqlite`, and is there again after a refresh or restart. Moves on the board that you have not added to the repertoire are not saved. Unlike the cache, this file cannot be rebuilt, so export a PGN or copy the file (with the server stopped) as a backup. "Unexported changes" means the repertoire differs from its last export.

If the server stops answering, the app says so and keeps your changes in the page until they can be saved. Edit in one tab at a time: the last tab to save a repertoire replaces what another tab saved.

## Board

The engine, the current line and the opening explorer are to the right of the board. To the left are the repertoire's moves from the position, and buttons to add the position to the repertoire or delete it. In the current line, moves with a dashed border are not in the repertoire yet. Click a move to go to its position.

The bar beside the board shows the engine's evaluation: the more white it is, the better White stands. The number is the advantage in pawns, or the moves until mate, like `M3`, at the end of the side that is ahead. Your side is at the bottom.

Blue arrows are the repertoire's moves from the position. A green arrow is the engine's top move, shown only when it is not in the repertoire. The **Arrows** buttons under the board turn each kind on or off. With the repertoire arrows off, the engine's top move always has an arrow. Click a move in an engine line to play the line up to that move.

## Graph

Each circle is a position, named after the move that reaches it on its main path, and each ring is one half-move further from the start. White's moves are white and Black's are dark. Click a circle to open its position on the board.

When lines transpose, the other ways into a position are drawn as edges labeled with their move. One that would cross another edge, sweep too far around, or not lead exactly one ring outward appears as a numbered badge on both of its positions instead. Hover a badge to highlight the other end, or click it to go there.

### Expand Repertoire

Open **Expand Repertoire** on the graph and choose time controls and average ratings. The app finds the opponent move you are most likely to face that your repertoire does not cover, at the end of a line or in the middle of one. It adds the move and opens the new position on the board so you can choose your answer.

"Most likely" is the chance that the move comes up when you follow your repertoire against a random player from those Lichess games. Each opponent reply counts by how often it is played in its position. Your own moves count as certain, however rare they are, so deep lines of your main defense can come before odd first moves. Where your repertoire has several moves in a position, each of them counts as certain. When your opponent can reach the same position in several ways, the chances add up.

The search starts from the first move and looks up the most likely positions first. It stops as soon as nothing left looks more likely than what it found. The move is added, and the app goes on to find the next one, even while you are on another screen, so the next click can usually add it at once. It also searches again when you edit the repertoire, because your answer can make another position the most likely.

Lichess limits how many positions can be looked up in a row, and then the search pauses for a minute. To avoid that, only positions with your opponent to move are looked up, and none twice. Changing the filters or reloading the page drops the position that was ready, but the server keeps the Lichess results. This needs the Lichess token. The filters are shared with the opening explorer.

### Incomplete lines

When lines end with your opponent's move, **Incomplete lines** on the graph shows how many there are. Open it for the list, shortest first, and click a line to open it on the board and add your answer.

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
