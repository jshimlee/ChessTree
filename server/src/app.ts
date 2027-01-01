import Fastify, { type FastifyReply } from 'fastify';
import type { ErrorResult } from '../../shared/api.ts';
import { ServiceError } from './errors.ts';
import { type FilterQuery, parseFilter } from './filter.ts';
import type { Importer } from './importer.ts';
import type { RepertoireDatabase } from './repertoires.ts';
import type { Services } from './services.ts';

/** Well above any real repertoire. A move takes about 150 bytes. */
const MAX_REPERTOIRE_BYTES = 64 * 1024 * 1024;

type PositionQuery = { Querystring: { fen?: string } & FilterQuery };

export function buildApp(
  { explore, evaluate }: Services,
  importer: Importer,
  repertoires: RepertoireDatabase,
) {
  const app = Fastify();

  app.get<PositionQuery>('/api/explorer', (request, reply) =>
    explore(request.query.fen, parseFilter(request.query), abortedWhenClosed(reply)),
  );
  app.get<PositionQuery>('/api/engine', (request, reply) =>
    evaluate(request.query.fen, abortedWhenClosed(reply)),
  );

  app.get<{ Querystring: { player?: string } }>('/api/chesscom', (request) =>
    importer.status(request.query.player),
  );
  app.post('/api/chesscom/import', (request) => importer.start(request.body));
  app.post('/api/chesscom/cancel', () => {
    importer.cancel();
    return {};
  });

  app.get('/api/repertoires', () => repertoires.list());
  app.put<{ Params: { id: string } }>(
    '/api/repertoires/:id',
    { bodyLimit: MAX_REPERTOIRE_BYTES },
    (request) => {
      repertoires.save(request.params.id, request.body);
      return {};
    },
  );
  app.delete<{ Params: { id: string } }>('/api/repertoires/:id', (request) => {
    repertoires.remove(request.params.id);
    return {};
  });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof ServiceError) {
      const result: ErrorResult = { code: error.code, message: error.message };
      return reply.status(error.status).send(result);
    }
    // The client has gone, so there is nobody to answer.
    if (reply.raw.destroyed) return reply.hijack();
    console.error(error);
    return reply.status(500).send({ message: 'Something went wrong on the server.' });
  });

  return app;
}

/** Stops work for positions the user has already moved past. */
function abortedWhenClosed(reply: FastifyReply): AbortSignal {
  const controller = new AbortController();
  reply.raw.once('close', () => controller.abort());
  return controller.signal;
}
