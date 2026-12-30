import { buildApp } from './app.ts';

const port = Number(process.env.PORT ?? 3001);
const app = buildApp({ lichessToken: process.env.LICHESS_TOKEN });

const address = await app.listen({ port, host: '127.0.0.1' });
console.log(`Server listening on ${address}`);
