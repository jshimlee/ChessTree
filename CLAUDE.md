# ChessTree

A locally hosted web app for building, visualizing and drilling chess opening repertoires. The MVP is complete: board and PGN, graph, explorer and engine, training. Accounts, Chess.com import and Expand Repertoire were added after it. This file replaces the original build prompt. Setup and user-facing behavior are in `README.md`.

## Working agreement

- Build one milestone at a time. Then say how to run and check it, and stop for feedback.
- Ask before making a product decision that isn't covered here.
- Commit only when asked. Work on `mvp`, and merge to `main` when told to.
- Never read or print `.env`. It holds the user's Lichess token.

## Commands

`npm run dev` (client 5173, API 3001), `npm test`, `npm run typecheck`, `npm run build`. Needs Node 24+, which runs the server's TypeScript directly and provides `node:sqlite`.

The user often has `npm run dev` running. Don't stop it. Vite refuses a second dev server for this project, so test a build in the browser instead. The Codespace lacks the system libraries headless Chromium needs.

## Layout

npm workspaces `client` (React, Vite) and `server` (Fastify), plus `shared/api.ts` for API types and filter options.

- `client/src/core`: pure logic, no React. Most tests are here.
  - `position.ts`: position keys, move IDs, legal moves
  - `repertoire.ts`: add lines, delete positions
  - `line.ts`: the line on the board
  - `pgnImport.ts`, `pgnExport.ts`
  - `branchOrder.ts`, `graphLayout.ts`: graph layout
  - `training.ts`: path selection and drill state
  - `ExpansionQueue.ts`: keeps the next Expand Repertoire move ready
  - `expansion.ts`: finds the move that Expand Repertoire adds, and opponent moves without an answer
- `client/src/storage`: `RepertoireStore`, the only access to repertoires. `ServerRepertoireStore.ts` keeps them on the server, and `SaveQueue.ts` orders and retries saves. `useAccounts.ts` keeps the usernames in the browser.
- `client/src/board`, `panels`, `screens`, `components`: UI
- `server/src`: `services.ts` (cache and fallback order), `lichess.ts`, `stockfish.ts`, `cache.ts`, `filter.ts`; `chesscom.ts` (API and PGN reading), `importer.ts` (background import), `games.ts` (imported games), `repertoires.ts` (repertoire database)
- `examples/`: PGNs with transpositions and a loop, also used by tests

## Rules to keep

**Data**
- A repertoire is a directed graph, not a tree. Transpositions merge and loops are allowed.
- A position key is a FEN without counters. The en passant square is kept only when a capture is legal.
- Move IDs are `positionKey|uci`, so they survive export and re-import. Future mastery tracking depends on this.
- Repertoires are immutable, and an edit that changes nothing returns the same object. Whether the latest version was exported is saved with it.
- Repertoires are saved whole in `server/data/repertoires.sqlite`, on every change. Never delete this file: unlike the cache, it cannot be rebuilt. Two tabs editing the same repertoire overwrite each other.
- All moves from a position are equal. There is no main line in the data.

**Board**
- The board is in the center and takes most of the window's height. On the right, from the top: engine, current line, explorer. The line and the explorer scroll by themselves; the page must not scroll on a laptop. The top left has the repertoire moves from the position, "Add position" and "Delete position"; the space below is kept free for another feature. Below 1120px everything is stacked.
- The current line has White's and Black's moves in columns. Moves outside the repertoire are dashed, green and italic.
- Blue arrows are repertoire moves. A green arrow is the engine's top move, only when it is not in the repertoire. Each kind can be turned off; without the repertoire arrows, the engine's top move is always shown.
- The evaluation bar is on the board screen only, since in training it would give hints. It keeps its level while the next position is analyzed, but hides the number.
- "Add position" adds the moves up to the position on the board, not the moves after it.
- Clicking a move in an engine line plays the line up to it.

**PGN**
- Each move is written once; a transposed line stops where its continuation is written elsewhere. Round trips must preserve every position and move.
- Name is in `Event`, side in `Orientation`. Several games in a file merge. Games from a custom position are skipped, and comments are dropped.

**Graph** (the user changed these from the original spec)
- A node shows only the move on its main path, which the layout chooses to hide the fewest edges. Other drawn edges into it carry their own move as a label. No other edges are labeled.
- All nodes are one size, on evenly spaced concentric rings by shortest distance from the start. Rings must look clearly different from edges.
- Draw an edge only if it goes one ring outward, crosses nothing and is not too long (`MAX_ARC`). Main-path edges are always drawn. Every other move becomes a numbered badge on both nodes.
- Nodes, badges and labels must not overlap. The tests check this.

**Expand Repertoire** (box on the graph screen)
- Adds the opponent move outside the repertoire that is most likely to come up in a game, at a leaf or in the middle of a line, then opens the new position on the board.
- "Likely" means the probability against a random player from the filtered games: the product of the opponent's move shares along the line. Each of the user's own moves counts as certain, also where there are several (the user chose this over an even split). Transposing routes add up where the opponent chooses between them; where the user does, the best one counts. Raw game counts cannot be used: they penalize rare user moves and include other move orders.
- The search goes from the start, most likely position first, and stops when no position left can beat the best move found. Moves that close a loop are ignored.
- Lichess's rate limit is what makes searches slow, so save requests. Only positions with the opponent to move are looked up, and `ExpansionQueue` remembers the answers, so a new search asks only about new positions. It still walks from the start, which takes no requests and stays right after any edit.
- A reply that transposes to a repertoire position is followed, not added.
- The client asks `/api/explorer` for one position at a time, and waits a minute when rate limited. Searches go on when the user leaves the graph screen, but then the move found is kept instead of added.
- Once the user has asked for a move, the next one is always kept ready: the app searches again by itself when a move is added or the repertoire is edited. Never add a ready move found for an older version of the repertoire or for other filters.
- It always uses the Lichess database. Time controls and ratings are shared with the explorer's filter.

**Incomplete lines** (list on the graph screen)
- A line is incomplete when it ends with the opponent's move and the game is not over. The list shows their number and is hidden when there are none. Clicking one opens it on the board.

**Lichess and engine**
- The token stays on the server. The explorer requires it. Cloud eval works without it, but send it there too: its daily limit is per account with a token, and shared by the whole network without one.
- Lichess wants one request at a time, a `User-Agent`, and a minute's pause after a 429. `lichess.ts` handles all three.
- Engine order: cache, Lichess cloud, local Stockfish. The cloud is used only if it has three lines, or as many as there are legal moves. A Stockfish result is final only if the cloud answered; if the cloud was unavailable, ask it again on the next visit.
- Scores are always from White's point of view. Lichess writes castling as `e1h1`.
- Lichess problems show a clear message and never break the rest of the app.

**Accounts and player games**
- Usernames are entered only on the Account screen and are meant to be the user's own. Nothing checks this until sign-in exists.
- The explorer's Player view counts only games played as the repertoire's side, and adds Lichess and Chess.com together unless the user turns one off. The client then leaves out that username.
- Lichess collects a player's games on demand. The server listens briefly and returns `indexing`, and the client asks again until it is done.
- Chess.com has no position lookup, so games are imported into `server/data/games.sqlite`, separate from the disposable cache. One request at a time, newest month first, with a minute's pause after a 429.
- Imports only add games. Fully imported past months are skipped, which is also how a stopped import continues.
- Only the first 20 moves are kept. Daily games, variants and custom positions are left out.

**Training**
- Same layout as the board screen: board in the center, feedback and the moves so far on the right. The moves look like the current line, but cannot be clicked.
- Pick a random leaf, then a random path that repeats no position. If every line loops, walk until stuck.
- Another repertoire move counts as correct, but is taken back and the path move is highlighted. A move outside the repertoire is taken back, with Retry or Reveal.
- A completed line has a button that opens its last position on the board screen. Training must not change the board screen otherwise, because that would show the answers.

## Gotchas

- chessground caches the board's position on the page. `Board.tsx` clears it before each click; without that, clicks miss after the layout shifts.
- To take back a refused move, `PlayableBoard` needs a new `onMove` function.
- The project is GPL-3.0-or-later, because of chessground and Stockfish.

## Not built

Sign-in, removing imported games in the app, hosting, Lichess study import, and mastery levels for each of the user's own moves. The next step has not been chosen, so ask.
