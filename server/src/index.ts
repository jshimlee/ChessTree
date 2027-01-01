import { fileURLToPath } from 'node:url';
import { buildApp } from './app.ts';
import { Cache } from './cache.ts';
import { createChesscomClient } from './chesscom.ts';
import { GameStore } from './games.ts';
import { createImporter } from './importer.ts';
import { createLichessClient } from './lichess.ts';
import { RepertoireDatabase } from './repertoires.ts';
import { createServices } from './services.ts';
import { createStockfish } from './stockfish.ts';

const { LICHESS_TOKEN, STOCKFISH_PATH, PORT } = process.env;

const cache = new Cache(fileURLToPath(new URL('../data/cache.sqlite', import.meta.url)));
const games = new GameStore(fileURLToPath(new URL('../data/games.sqlite', import.meta.url)));
const repertoires = new RepertoireDatabase(
  fileURLToPath(new URL('../data/repertoires.sqlite', import.meta.url)),
);
const importer = createImporter(games, createChesscomClient());
const engine = createStockfish({ depth: 20, milliseconds: 8000 }, STOCKFISH_PATH || undefined);
const lichess = createLichessClient(LICHESS_TOKEN?.trim());
const app = buildApp(createServices(cache, lichess, engine, games), importer, repertoires);

app.addHook('onClose', async () => {
  importer.cancel();
  engine.close();
  games.close();
  repertoires.close();
  cache.close();
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void app.close().then(() => process.exit(0)));
}

const address = await app.listen({ port: Number(PORT || 3001), host: '127.0.0.1' });
console.log(`Server listening on ${address}`);
if (!LICHESS_TOKEN) console.log('No LICHESS_TOKEN set, so the opening explorer is off. See README.md.');
